import { env } from "../../config/env";
import {
  AIGenerationResult,
  AIDecomposeInput,
  AIDecompositionResult,
  AIEmbeddingResult,
  AISubtaskSchema,
  AITaskParseInput,
  AITaskSuggestion,
  AITaskSuggestionSchema,
  RawGeminiOutput,
} from "./ai.types";
import { CircuitBreaker } from "./circuit-breaker";
import {
  DeterministicParser,
  resolveEndOfDayToUtc,
} from "./deterministic-parser";
import { PromptService } from "./prompt.service";
import { IAIProvider } from "./providers/ai-provider.interface";
import { AIProviderError, GeminiProvider } from "./providers/gemini.provider";
import { TelemetryService } from "../telemetry/telemetry.service";
import {
  AITraceContext,
  AIUsageMetrics,
} from "../telemetry/telemetry.types";

function classifySafeErrorCategory(err: unknown): string {
  if (err && typeof (err as any).kind === "string") {
    return (err as any).kind;
  }
  if (err && (err as any).name === "ZodError") {
    return "VALIDATION_ERROR";
  }
  if (err && (err as any).name === "AbortError") {
    return "TIMEOUT";
  }
  return "PROVIDER_ERROR";
}

export class AIService {
  private static instance: AIService | null = null;

  private provider: IAIProvider;
  private deterministicParser: DeterministicParser;
  private textCircuitBreaker: CircuitBreaker;
  private embeddingCircuitBreaker: CircuitBreaker;
  private maxRetries: number;
  private timeoutMs: number;
  private secondaryModelId?: string;

  constructor(
    provider?: IAIProvider,
    deterministicParser?: DeterministicParser,
    circuitBreaker?: CircuitBreaker,
    options?: {
      maxRetries?: number;
      timeoutMs?: number;
      secondaryModelId?: string;
      textCircuitBreaker?: CircuitBreaker;
      embeddingCircuitBreaker?: CircuitBreaker;
    }
  ) {
    this.deterministicParser = deterministicParser || new DeterministicParser();

    this.maxRetries = options?.maxRetries ?? env.AI_MAX_RETRIES;
    this.timeoutMs = options?.timeoutMs ?? env.AI_TIMEOUT_MS;
    this.secondaryModelId = options?.secondaryModelId ?? env.AI_MODEL_FALLBACK;

    if (options?.textCircuitBreaker || options?.embeddingCircuitBreaker) {
      this.textCircuitBreaker =
        options.textCircuitBreaker ||
        new CircuitBreaker(
          env.AI_CIRCUIT_FAILURE_THRESHOLD,
          env.AI_CIRCUIT_RESET_TIMEOUT_MS
        );
      this.embeddingCircuitBreaker =
        options.embeddingCircuitBreaker ||
        new CircuitBreaker(
          env.AI_CIRCUIT_FAILURE_THRESHOLD,
          env.AI_CIRCUIT_RESET_TIMEOUT_MS
        );
    } else if (circuitBreaker) {
      this.textCircuitBreaker = circuitBreaker;
      this.embeddingCircuitBreaker = circuitBreaker;
    } else {
      this.textCircuitBreaker = new CircuitBreaker(
        env.AI_CIRCUIT_FAILURE_THRESHOLD,
        env.AI_CIRCUIT_RESET_TIMEOUT_MS
      );
      this.embeddingCircuitBreaker = new CircuitBreaker(
        env.AI_CIRCUIT_FAILURE_THRESHOLD,
        env.AI_CIRCUIT_RESET_TIMEOUT_MS
      );
    }

    this.provider =
      provider ||
      new GeminiProvider(
        env.GEMINI_API_KEY,
        env.AI_MODEL_FAST,
        this.timeoutMs,
        env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001"
      );
  }

  public static getInstance(): AIService {
    if (!this.instance) {
      this.instance = new AIService();
    }
    return this.instance;
  }

  /**
   * For testing: resets singleton instance
   */
  public static setInstance(service: AIService | null): void {
    this.instance = service;
  }

  /**
   * Main entrypoint for parsing an unstructured user prompt into a structured task preview.
   * Guarantees non-destructive execution (no DB writes) and transparent offline fallback.
   */
  public async parseTaskPrompt(
    input: AITaskParseInput,
    traceContext?: AITraceContext
  ): Promise<AIGenerationResult> {
    const startTime = Date.now();
    const promptVersion = "v1_smart_capture";

    // 1. If remote AI is not configured, immediately use deterministic offline parser
    if (!this.provider.isConfigured()) {
      const suggestion = this.deterministicParser.parse(input);
      const latencyMs = Date.now() - startTime;
      if (traceContext?.workspaceId) {
        TelemetryService.recordTraceNonBlocking({
          traceContext,
          operationType: "smart_capture",
          provider: "deterministic",
          modelUsed: "deterministic-parser",
          promptVersion,
          latencyMs,
          totalTokens: 0,
          fallbackUsed: true,
          outcome: "FALLBACK",
          errorCategory: "NOT_CONFIGURED",
        });
      }
      return {
        suggestion,
        source: "deterministic",
        latencyMs,
      };
    }

    // 2. Query Circuit Breaker
    const { allowed, generation } = this.textCircuitBreaker.canExecute();
    if (!allowed) {
      // Breaker is OPEN or HALF_OPEN probe active -> Route to fallback
      const suggestion = this.deterministicParser.parse(input);
      const latencyMs = Date.now() - startTime;
      if (traceContext?.workspaceId) {
        TelemetryService.recordTraceNonBlocking({
          traceContext,
          operationType: "smart_capture",
          provider: "deterministic",
          modelUsed: "deterministic-parser",
          promptVersion,
          latencyMs,
          totalTokens: 0,
          fallbackUsed: true,
          outcome: "FALLBACK",
          errorCategory: "CIRCUIT_OPEN",
        });
      }
      return {
        suggestion,
        source: "deterministic",
        latencyMs,
      };
    }

    // 3. Attempt Generation with bounded retries and fallback
    let capturedUsage: AIUsageMetrics = {};
    try {
      const { systemInstruction, userContent } = PromptService.getPromptComponents(
        "v1_smart_capture.txt",
        {
          rawPrompt: input.rawPrompt,
          userTimezone: input.userTimezone || "UTC",
          currentDate: input.referenceDate || new Date().toISOString(),
        }
      );

      const execution = await this.executeWithRetryAndModelFallbackDetailed(
        input,
        userContent,
        generation,
        undefined,
        systemInstruction,
        (u) => {
          capturedUsage = u;
        }
      );

      // Record successful execution in circuit breaker
      this.textCircuitBreaker.recordSuccess(generation);

      // Post-process raw Gemini output to strict Flowzen format
      const suggestion = this.postProcessRawOutput(execution.rawOutput, input);
      const latencyMs = Date.now() - startTime;
      const modelUsed =
        execution.actualModelUsed ||
        this.provider.getDefaultModelId() ||
        "gemini";

      if (traceContext?.workspaceId) {
        TelemetryService.recordTraceNonBlocking({
          traceContext,
          operationType: "smart_capture",
          provider: "gemini",
          modelUsed,
          promptVersion,
          latencyMs,
          totalTokens: capturedUsage.totalTokens ?? 0,
          inputTokens: capturedUsage.promptTokens,
          outputTokens: capturedUsage.completionTokens,
          fallbackUsed: execution.secondaryFallbackUsed,
          outcome: execution.secondaryFallbackUsed ? "FALLBACK" : "SUCCESS",
          errorCategory: execution.primaryErrorCategory,
        });
      }

      return {
        suggestion,
        source: "gemini",
        modelUsed,
        latencyMs,
      };
    } catch (err) {
      // All remote attempts or validation failed -> Fallback to deterministic parser
      const suggestion = this.deterministicParser.parse(input);
      const latencyMs = Date.now() - startTime;
      if (traceContext?.workspaceId) {
        TelemetryService.recordTraceNonBlocking({
          traceContext,
          operationType: "smart_capture",
          provider: "deterministic",
          modelUsed: "deterministic-parser",
          promptVersion,
          latencyMs,
          totalTokens: 0,
          fallbackUsed: true,
          outcome: "FALLBACK",
          errorCategory: classifySafeErrorCategory(err),
        });
      }
      return {
        suggestion,
        source: "deterministic",
        latencyMs,
      };
    }
  }

  /**
   * Main entrypoint for decomposing a task into actionable, sequential subtasks.
   * Guarantees non-destructive execution (0 DB writes) and transparent offline fallback.
   */
  public async decomposeTask(
    input: AIDecomposeInput,
    traceContext?: AITraceContext
  ): Promise<AIDecompositionResult> {
    const startTime = Date.now();
    const promptVersion = "v2_detailed_breakdown";

    // 1. If remote AI is not configured, immediately use deterministic offline parser
    if (!this.provider.isConfigured()) {
      const { subtasks, mode } = this.deterministicParser.decompose(input);
      const latencyMs = Date.now() - startTime;
      if (traceContext?.workspaceId) {
        TelemetryService.recordTraceNonBlocking({
          traceContext,
          operationType: "decompose",
          provider: "deterministic",
          modelUsed: "deterministic-parser",
          promptVersion,
          latencyMs,
          totalTokens: 0,
          fallbackUsed: true,
          outcome: "FALLBACK",
          errorCategory: "NOT_CONFIGURED",
          metadata: { mode },
        });
      }
      return {
        subtasks,
        mode,
        source: "deterministic",
        latencyMs,
      };
    }

    // 2. Query Circuit Breaker
    const { allowed, generation } = this.textCircuitBreaker.canExecute();
    if (!allowed) {
      const { subtasks, mode } = this.deterministicParser.decompose(input);
      const latencyMs = Date.now() - startTime;
      if (traceContext?.workspaceId) {
        TelemetryService.recordTraceNonBlocking({
          traceContext,
          operationType: "decompose",
          provider: "deterministic",
          modelUsed: "deterministic-parser",
          promptVersion,
          latencyMs,
          totalTokens: 0,
          fallbackUsed: true,
          outcome: "FALLBACK",
          errorCategory: "CIRCUIT_OPEN",
          metadata: { mode },
        });
      }
      return {
        subtasks,
        mode,
        source: "deterministic",
        latencyMs,
      };
    }

    // 3. Attempt Generation with bounded retries and fallback
    let capturedUsage: AIUsageMetrics = {};
    try {
      const combinedPrompt = [input.title || "", input.description || ""]
        .filter(Boolean)
        .join("\n");
      const { systemInstruction, userContent } = PromptService.getPromptComponents(
        "v2_detailed_breakdown.txt",
        {
          rawPrompt: combinedPrompt,
          userTimezone: input.userTimezone || "UTC",
          currentDate: input.referenceDate || new Date().toISOString(),
        }
      );

      // Prefer AI_MODEL_COMPLEX if configured, else default fast model
      const preferredModel =
        env.AI_MODEL_COMPLEX || this.provider.getDefaultModelId();

      const parseInput: AITaskParseInput = {
        rawPrompt: combinedPrompt,
        userTimezone: input.userTimezone,
        referenceDate: input.referenceDate,
      };

      const execution = await this.executeWithRetryAndModelFallbackDetailed(
        parseInput,
        userContent,
        generation,
        preferredModel,
        systemInstruction,
        (u) => {
          capturedUsage = u;
        }
      );

      // Record successful execution in circuit breaker
      this.textCircuitBreaker.recordSuccess(generation);

      // Extract and sanitize subtasks
      const rawSubtasks = (execution.rawOutput.subtasks || []).slice(0, 8);
      const subtasks = rawSubtasks.map((st, idx) => ({
        id: st.id || `subtask-${idx + 1}`,
        title: st.title.slice(0, 160).trim(),
        completed: false as const,
      }));

      // Validate each subtask strictly with AISubtaskSchema
      const validatedSubtasks = subtasks.map((s) => AISubtaskSchema.parse(s));
      const latencyMs = Date.now() - startTime;
      const modelUsed = execution.actualModelUsed || preferredModel || "gemini";

      if (traceContext?.workspaceId) {
        TelemetryService.recordTraceNonBlocking({
          traceContext,
          operationType: "decompose",
          provider: "gemini",
          modelUsed,
          promptVersion,
          latencyMs,
          totalTokens: capturedUsage.totalTokens ?? 0,
          inputTokens: capturedUsage.promptTokens,
          outputTokens: capturedUsage.completionTokens,
          fallbackUsed: execution.secondaryFallbackUsed,
          outcome: execution.secondaryFallbackUsed ? "FALLBACK" : "SUCCESS",
          errorCategory: execution.primaryErrorCategory,
          metadata: {
            mode: "explicit",
            subtaskCount: validatedSubtasks.length,
          },
        });
      }

      return {
        subtasks: validatedSubtasks,
        mode: "explicit",
        source: "gemini",
        modelUsed,
        latencyMs,
      };
    } catch (err) {
      // All remote attempts or validation failed -> Fallback to deterministic parser
      const { subtasks, mode } = this.deterministicParser.decompose(input);
      const latencyMs = Date.now() - startTime;
      if (traceContext?.workspaceId) {
        TelemetryService.recordTraceNonBlocking({
          traceContext,
          operationType: "decompose",
          provider: "deterministic",
          modelUsed: "deterministic-parser",
          promptVersion,
          latencyMs,
          totalTokens: 0,
          fallbackUsed: true,
          outcome: "FALLBACK",
          errorCategory: classifySafeErrorCategory(err),
          metadata: { mode, subtaskCount: subtasks.length },
        });
      }
      return {
        subtasks,
        mode,
        source: "deterministic",
        latencyMs,
      };
    }
  }

  /**
   * Executes remote generation with bounded retries and optional secondary model fallback
   */
  private async executeWithRetryAndModelFallbackDetailed(
    input: AITaskParseInput,
    prompt: string,
    generation: number,
    modelIdOverride?: string,
    systemInstruction?: string,
    onUsage?: (usage: AIUsageMetrics) => void
  ): Promise<{
    rawOutput: RawGeminiOutput;
    actualModelUsed?: string;
    secondaryFallbackUsed: boolean;
    primaryErrorCategory: string | null;
  }> {
    let lastError: unknown = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      if (typeof timer.unref === "function") timer.unref();

      try {
        const rawOutput = await this.provider.generateTaskSuggestion(
          input,
          prompt,
          {
            modelId: modelIdOverride,
            timeoutMs: this.timeoutMs,
            signal: controller.signal,
            systemInstruction,
            onUsage,
          }
        );
        clearTimeout(timer);
        return {
          rawOutput,
          actualModelUsed: modelIdOverride ?? this.provider.getDefaultModelId(),
          secondaryFallbackUsed: false,
          primaryErrorCategory: null,
        };
      } catch (err: any) {
        clearTimeout(timer);
        lastError = err;

        if (err instanceof AIProviderError) {
          // Permanent Auth Failure -> Do NOT retry; record failure and bubble up
          if (err.kind === "PERMANENT_AUTH_ERROR") {
            throw err;
          }

          // Model Not Found -> Try secondary model if configured and not yet attempted
          if (err.kind === "MODEL_NOT_FOUND" && this.secondaryModelId) {
            try {
              const secController = new AbortController();
              const secTimer = setTimeout(() => secController.abort(), this.timeoutMs);
              if (typeof secTimer.unref === "function") secTimer.unref();

              const fallbackOutput = await this.provider.generateTaskSuggestion(
                input,
                prompt,
                {
                  modelId: this.secondaryModelId,
                  timeoutMs: this.timeoutMs,
                  signal: secController.signal,
                  systemInstruction,
                  onUsage,
                }
              );
              clearTimeout(secTimer);
              return {
                rawOutput: fallbackOutput,
                actualModelUsed: this.secondaryModelId,
                secondaryFallbackUsed: true,
                primaryErrorCategory: "MODEL_NOT_FOUND",
              };
            } catch (secErr) {
              lastError = secErr;
              break;
            }
          }
        }

        // Apply backoff before next retry on transient errors
        if (attempt < this.maxRetries) {
          const backoffMs = 50 * Math.pow(2, attempt);
          await new Promise((resolve) => setTimeout(resolve, backoffMs));
        }
      }
    }

    // Retries exhausted: report failure to circuit breaker
    this.textCircuitBreaker.recordFailure(generation);
    throw lastError;
  }

  /**
   * Post-processes and strictly validates raw Gemini output.
   * Converts YYYY-MM-DD due dates to verified end-of-day UTC ISO timestamps.
   */
  private postProcessRawOutput(
    raw: RawGeminiOutput,
    input: AITaskParseInput
  ): AITaskSuggestion {
    let resolvedDueDate: string | null = null;

    if (raw.dueDate && raw.dueDate.trim().length > 0) {
      const dateMatch = raw.dueDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (dateMatch && input.userTimezone) {
        const y = parseInt(dateMatch[1], 10);
        const m = parseInt(dateMatch[2], 10);
        const d = parseInt(dateMatch[3], 10);
        const eodResult = resolveEndOfDayToUtc(y, m, d, input.userTimezone);
        if (eodResult.success) {
          resolvedDueDate = eodResult.isoString;
        }
      }
      // If conversion failed or timezone was invalid, resolvedDueDate remains null (never guess)
    }

    // Format and sanitize subtasks
    const subtasks = (raw.subtasks || []).slice(0, 8).map((st, idx) => ({
      id: st.id || `subtask-${idx + 1}`,
      title: st.title.slice(0, 160).trim(),
      completed: false as const,
    }));

    const taskCandidate: AITaskSuggestion = {
      title: raw.title.slice(0, 200).trim(),
      description: raw.description ? raw.description.slice(0, 2000).trim() : null,
      priority: raw.priority,
      status: "TODO",
      dueDate: resolvedDueDate,
      subtasks,
    };

    return AITaskSuggestionSchema.parse(taskCandidate);
  }

  public getTextCircuitBreaker(): CircuitBreaker {
    return this.textCircuitBreaker;
  }

  public getEmbeddingCircuitBreaker(): CircuitBreaker {
    return this.embeddingCircuitBreaker;
  }

  public getCircuitBreaker(): CircuitBreaker {
    return this.textCircuitBreaker;
  }

  public getProvider(): IAIProvider {
    return this.provider;
  }

  public getDeterministicParser(): DeterministicParser {
    return this.deterministicParser;
  }

  /**
   * Generates a 768-dimensional embedding for task semantic similarity.
   * Guarantees zero fake vectors and returns a controlled unavailable result
   * when AI is unconfigured, circuit breaker is tripped, or provider fails.
   */
  public async generateTaskEmbedding(
    text: string,
    options?: {
      signal?: AbortSignal;
      timeoutMs?: number;
      traceContext?: AITraceContext;
      skipTelemetry?: boolean;
      onMetrics?: (metrics: {
        totalTokens: number;
        errorCategory: string | null;
        modelUsed: string;
      }) => void;
    }
  ): Promise<AIEmbeddingResult> {
    const startTime = Date.now();
    const promptVersion = "embedding_v1";
    const configuredModel =
      (this.provider as any).getDefaultEmbeddingModelId?.() ||
      env.GEMINI_EMBEDDING_MODEL ||
      "gemini-embedding-001";

    // 1. If remote AI is not configured, immediately return controlled unavailable result
    const isConfigured =
      this.provider.isConfigured() ||
      (typeof this.provider.isEmbeddingConfigured === "function" &&
        this.provider.isEmbeddingConfigured());

    if (!isConfigured) {
      const latencyMs = Date.now() - startTime;
      options?.onMetrics?.({
        totalTokens: 0,
        errorCategory: "NOT_CONFIGURED",
        modelUsed: configuredModel,
      });
      if (options?.traceContext?.workspaceId && !options?.skipTelemetry) {
        TelemetryService.recordTraceNonBlocking({
          traceContext: options.traceContext,
          operationType: "embedding",
          provider: "gemini",
          modelUsed: configuredModel,
          promptVersion,
          latencyMs,
          totalTokens: 0,
          fallbackUsed: true,
          outcome: "UNAVAILABLE",
          errorCategory: "NOT_CONFIGURED",
        });
      }
      return {
        status: "UNAVAILABLE",
        reason: "AI provider is not configured or has been permanently disabled",
        latencyMs,
      };
    }

    // 2. Query Circuit Breaker
    const { allowed, generation } = this.embeddingCircuitBreaker.canExecute();
    if (!allowed) {
      const latencyMs = Date.now() - startTime;
      options?.onMetrics?.({
        totalTokens: 0,
        errorCategory: "CIRCUIT_OPEN",
        modelUsed: configuredModel,
      });
      if (options?.traceContext?.workspaceId && !options?.skipTelemetry) {
        TelemetryService.recordTraceNonBlocking({
          traceContext: options.traceContext,
          operationType: "embedding",
          provider: "gemini",
          modelUsed: configuredModel,
          promptVersion,
          latencyMs,
          totalTokens: 0,
          fallbackUsed: true,
          outcome: "UNAVAILABLE",
          errorCategory: "CIRCUIT_OPEN",
        });
      }
      return {
        status: "UNAVAILABLE",
        reason: "Circuit breaker is OPEN or in half-open probe state",
        latencyMs,
      };
    }

    // 3. Attempt embedding generation
    const timeout = options?.timeoutMs ?? this.timeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    if (typeof timer.unref === "function") timer.unref();
    let capturedUsage: AIUsageMetrics = {};

    try {
      const embedding = await this.provider.generateEmbedding(text, {
        timeoutMs: timeout,
        signal: options?.signal || controller.signal,
        onUsage: (u) => {
          capturedUsage = u;
        },
      });
      clearTimeout(timer);

      this.embeddingCircuitBreaker.recordSuccess(generation);

      const latencyMs = Date.now() - startTime;
      const totalTokens = capturedUsage.totalTokens ?? 0;

      options?.onMetrics?.({
        totalTokens,
        errorCategory: null,
        modelUsed: configuredModel,
      });

      if (options?.traceContext?.workspaceId && !options?.skipTelemetry) {
        TelemetryService.recordTraceNonBlocking({
          traceContext: options.traceContext,
          operationType: "embedding",
          provider: "gemini",
          modelUsed: configuredModel,
          promptVersion,
          latencyMs,
          totalTokens,
          fallbackUsed: false,
          outcome: "SUCCESS",
          errorCategory: null,
          metadata: options.traceContext.taskId
            ? { taskId: options.traceContext.taskId, dimensions: 768 }
            : { dimensions: 768 },
        });
      }

      return {
        status: "SUCCESS",
        embedding,
        dimensions: 768,
        model: configuredModel,
        latencyMs,
      };
    } catch (err: any) {
      clearTimeout(timer);

      // Record failure in circuit breaker if it was an operational / network / timeout error
      if (err?.kind !== "NOT_CONFIGURED") {
        this.embeddingCircuitBreaker.recordFailure(generation);
      }

      const latencyMs = Date.now() - startTime;
      const errorCategory = classifySafeErrorCategory(err);

      options?.onMetrics?.({
        totalTokens: 0,
        errorCategory,
        modelUsed: configuredModel,
      });

      if (options?.traceContext?.workspaceId && !options?.skipTelemetry) {
        TelemetryService.recordTraceNonBlocking({
          traceContext: options.traceContext,
          operationType: "embedding",
          provider: "gemini",
          modelUsed: configuredModel,
          promptVersion,
          latencyMs,
          totalTokens: 0,
          fallbackUsed: true,
          outcome: "UNAVAILABLE",
          errorCategory,
          metadata: options.traceContext.taskId
            ? { taskId: options.traceContext.taskId }
            : undefined,
        });
      }

      return {
        status: "UNAVAILABLE",
        reason: err?.message || "Failed to generate embedding",
        latencyMs,
      };
    }
  }

  /**
   * Alias for generateTaskEmbedding
   */
  public async generateEmbedding(
    text: string,
    options?: {
      signal?: AbortSignal;
      timeoutMs?: number;
      traceContext?: AITraceContext;
      skipTelemetry?: boolean;
    }
  ): Promise<AIEmbeddingResult> {
    return this.generateTaskEmbedding(text, options);
  }
}
