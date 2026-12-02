import { GoogleGenAI } from "@google/genai";
import { env } from "../../../config/env";
import {
  EmbeddingCallOptions,
  IAIProvider,
  ProviderCallOptions,
} from "./ai-provider.interface";
import {
  AITaskParseInput,
  GEMINI_TASK_RESPONSE_SCHEMA,
  RawGeminiOutput,
  RawGeminiOutputSchema,
} from "../ai.types";

export type AIErrorKind =
  | "PERMANENT_AUTH_ERROR"
  | "MODEL_NOT_FOUND"
  | "TRANSIENT_SERVER_ERROR"
  | "TIMEOUT"
  | "INVALID_OUTPUT"
  | "NOT_CONFIGURED";

export class AIProviderError extends Error {
  constructor(
    public readonly kind: AIErrorKind,
    message: string,
    public readonly statusCode?: number,
    public readonly originalError?: unknown
  ) {
    super(message);
    this.name = "AIProviderError";
  }
}

export class GeminiProvider implements IAIProvider {
  private client: GoogleGenAI | null = null;
  private isPermanentlyDisabled: boolean = false;
  private embeddingModelId?: string;

  constructor(
    private readonly apiKey?: string,
    private readonly primaryModelId?: string,
    private readonly defaultTimeoutMs: number = 15000,
    embeddingModelId?: string
  ) {
    this.embeddingModelId =
      embeddingModelId || env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";
    if (this.apiKey && this.apiKey.trim().length > 0) {
      try {
        this.client = new GoogleGenAI({
          apiKey: this.apiKey.trim(),
          httpOptions: { timeout: this.defaultTimeoutMs },
        });
      } catch {
        this.client = null;
      }
    }
  }

  public isConfigured(): boolean {
    return (
      !this.isPermanentlyDisabled &&
      this.client !== null &&
      Boolean(this.primaryModelId && this.primaryModelId.trim().length > 0)
    );
  }

  public isEmbeddingConfigured(): boolean {
    return (
      !this.isPermanentlyDisabled &&
      this.client !== null &&
      Boolean(this.embeddingModelId && this.embeddingModelId.trim().length > 0)
    );
  }

  public getDefaultModelId(): string | undefined {
    return this.primaryModelId;
  }

  public getDefaultEmbeddingModelId(): string {
    return this.embeddingModelId || env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";
  }

  public async generateTaskSuggestion(
    _input: AITaskParseInput,
    prompt: string,
    options?: ProviderCallOptions
  ): Promise<RawGeminiOutput> {
    if (!this.isConfigured() || !this.client) {
      throw new AIProviderError(
        "NOT_CONFIGURED",
        "Gemini provider is not configured or has been permanently disabled"
      );
    }

    const model = options?.modelId || this.primaryModelId;
    if (!model) {
      throw new AIProviderError("NOT_CONFIGURED", "No model ID configured for generation");
    }

    try {
      const response = await this.client.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: options?.systemInstruction,
          responseMimeType: "application/json",
          responseSchema: GEMINI_TASK_RESPONSE_SCHEMA,
          abortSignal: options?.signal,
          temperature: 0.1,
        },
      });

      const responseText = response.text;
      if (!responseText) {
        throw new AIProviderError("INVALID_OUTPUT", "Gemini returned empty response text");
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(responseText);
      } catch (e) {
        throw new AIProviderError("INVALID_OUTPUT", "Failed to parse JSON response from Gemini", undefined, e);
      }

      const validationResult = RawGeminiOutputSchema.safeParse(parsedJson);
      if (!validationResult.success) {
        throw new AIProviderError(
          "INVALID_OUTPUT",
          `Gemini output did not match required schema: ${validationResult.error.message}`,
          undefined,
          validationResult.error
        );
      }

      const usageMeta = (response as any)?.usageMetadata;
      if (usageMeta && options?.onUsage) {
        options.onUsage({
          promptTokens:
            typeof usageMeta.promptTokenCount === "number"
              ? usageMeta.promptTokenCount
              : undefined,
          completionTokens:
            typeof usageMeta.candidatesTokenCount === "number"
              ? usageMeta.candidatesTokenCount
              : undefined,
          totalTokens:
            typeof usageMeta.totalTokenCount === "number"
              ? usageMeta.totalTokenCount
              : undefined,
        });
      }

      return validationResult.data;
    } catch (err: any) {
      if (err instanceof AIProviderError) {
        throw err;
      }

      // Classify error
      const status = err?.status || err?.statusCode;
      const message = String(err?.message || err);

      // 1. Permanent Auth / Permission Failures (401 / 403 / invalid API key)
      if (
        status === 401 ||
        status === 403 ||
        /API key not valid|PERMISSION_DENIED|unauthorized|forbidden/i.test(message)
      ) {
        this.isPermanentlyDisabled = true;
        throw new AIProviderError("PERMANENT_AUTH_ERROR", message, status || 401, err);
      }

      // 2. Model Not Found / Unsupported Capability (404)
      if (status === 404 || /not found|models\//i.test(message)) {
        throw new AIProviderError("MODEL_NOT_FOUND", message, 404, err);
      }

      // 3. Timeout / Abort
      if (err?.name === "AbortError" || /timeout|aborted|deadline/i.test(message)) {
        throw new AIProviderError("TIMEOUT", message, 408, err);
      }

      // 4. Transient Server Errors (429 / 5xx)
      throw new AIProviderError("TRANSIENT_SERVER_ERROR", message, status || 500, err);
    }
  }

  /**
   * Generates a 768-dimensional embedding vector for the provided text using Gemini Embedding API.
   * Performs strict validation (exactly 768 finite numbers) and classified error handling.
   */
  public async generateEmbedding(
    text: string,
    options?: EmbeddingCallOptions
  ): Promise<number[]> {
    if (!this.isConfigured() && !this.isEmbeddingConfigured()) {
      throw new AIProviderError(
        "NOT_CONFIGURED",
        "Gemini provider is not configured or has been permanently disabled"
      );
    }
    if (!this.client) {
      throw new AIProviderError(
        "NOT_CONFIGURED",
        "Gemini provider is not configured or has been permanently disabled"
      );
    }

    const sanitizedText = text?.trim();
    if (!sanitizedText || sanitizedText.length === 0) {
      throw new AIProviderError(
        "INVALID_OUTPUT",
        "Cannot generate embedding for empty text"
      );
    }

    const model =
      options?.modelId ||
      this.embeddingModelId ||
      env.GEMINI_EMBEDDING_MODEL ||
      "gemini-embedding-001";
    const taskType = options?.taskType || "SEMANTIC_SIMILARITY";
    const outputDimensionality = options?.outputDimensionality ?? 768;

    let internalSignal = options?.signal;
    let timer: NodeJS.Timeout | undefined;
    if (!internalSignal && options?.timeoutMs) {
      const controller = new AbortController();
      internalSignal = controller.signal;
      timer = setTimeout(() => controller.abort(), options.timeoutMs);
      if (typeof timer.unref === "function") timer.unref();
    }

    try {
      const response = await this.client.models.embedContent({
        model,
        contents: sanitizedText,
        config: {
          taskType,
          outputDimensionality,
          abortSignal: internalSignal,
        },
      });

      let rawValues: unknown;
      if (Array.isArray(response?.embeddings) && response.embeddings.length > 0) {
        rawValues = response.embeddings[0]?.values;
      } else if ((response as any)?.embedding?.values) {
        rawValues = (response as any).embedding.values;
      } else if (Array.isArray((response as any)?.values)) {
        rawValues = (response as any).values;
      }

      if (!rawValues || !Array.isArray(rawValues)) {
        throw new AIProviderError(
          "INVALID_OUTPUT",
          "Gemini embedding response was missing or malformed"
        );
      }

      if (rawValues.length !== 768) {
        throw new AIProviderError(
          "INVALID_OUTPUT",
          `Embedding vector must contain exactly 768 dimensions, received ${rawValues.length}`
        );
      }

      for (let i = 0; i < rawValues.length; i++) {
        const val = rawValues[i];
        if (typeof val !== "number" || !Number.isFinite(val)) {
          throw new AIProviderError(
            "INVALID_OUTPUT",
            `Embedding vector contains non-finite numeric element at index ${i}`
          );
        }
      }

      const usageMeta = (response as any)?.usageMetadata;
      if (usageMeta && options?.onUsage) {
        options.onUsage({
          promptTokens:
            typeof usageMeta.promptTokenCount === "number"
              ? usageMeta.promptTokenCount
              : undefined,
          totalTokens:
            typeof usageMeta.totalTokenCount === "number"
              ? usageMeta.totalTokenCount
              : undefined,
        });
      }

      return rawValues as number[];
    } catch (err: any) {
      if (err instanceof AIProviderError) {
        throw err;
      }

      // Classify error
      const status = err?.status || err?.statusCode;
      const message = String(err?.message || err);

      // 1. Permanent Auth / Permission Failures (401 / 403 / invalid API key)
      if (
        status === 401 ||
        status === 403 ||
        /API key not valid|PERMISSION_DENIED|unauthorized|forbidden/i.test(message)
      ) {
        this.isPermanentlyDisabled = true;
        throw new AIProviderError("PERMANENT_AUTH_ERROR", message, status || 401, err);
      }

      // 2. Model Not Found / Unsupported Capability (404)
      if (status === 404 || /not found|models\//i.test(message)) {
        throw new AIProviderError("MODEL_NOT_FOUND", message, 404, err);
      }

      // 3. Timeout / Abort
      if (err?.name === "AbortError" || /timeout|aborted|deadline/i.test(message)) {
        throw new AIProviderError("TIMEOUT", message, 408, err);
      }

      // 4. Transient Server Errors (429 / 5xx)
      throw new AIProviderError("TRANSIENT_SERVER_ERROR", message, status || 500, err);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  /**
   * For testing: allows injecting a mock client
   */
  public setClientForTesting(client: any): void {
    this.client = client;
  }

  /**
   * For testing: resets permanent disable flag
   */
  public resetPermanentDisable(): void {
    this.isPermanentlyDisabled = false;
  }
}
