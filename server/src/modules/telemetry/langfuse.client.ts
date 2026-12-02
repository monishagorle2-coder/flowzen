import crypto from "node:crypto";
import { LangfuseClient } from "@langfuse/client";
import { LangfuseSpanProcessor } from "@langfuse/otel";
import {
  propagateAttributes,
  setLangfuseTracerProvider,
  startObservation,
} from "@langfuse/tracing";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { env } from "../../config/env";
import { RecordAITraceInput } from "./telemetry.types";

const CREDENTIAL_PATTERN =
  /(Bearer\s+[A-Za-z0-9\-._~+/]+=*|sk-lf-[A-Za-z0-9\-_]+|pk-lf-[A-Za-z0-9\-_]+|AIza[0-9A-Za-z\-_]{10,}|eyJ[A-Za-z0-9\-_]+\.eyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+|(?:api[_-]?key|secret|password|jwt|cookie|token)\s*[:=]\s*[^\s,;]+)/gi;

export function redactSensitiveString(value: string): string {
  return value.replace(CREDENTIAL_PATTERN, "[REDACTED]");
}

function maskSpanData({ data }: { data: unknown }): unknown {
  if (typeof data === "string") {
    return redactSensitiveString(data);
  }
  if (Array.isArray(data)) {
    return data.map((item) => maskSpanData({ data: item }));
  }
  if (data && typeof data === "object") {
    const masked: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(data)) {
      if (/key|secret|token|cookie|jwt|auth|password|prompt|raw/i.test(key)) {
        masked[key] = "[REDACTED]";
      } else {
        masked[key] = maskSpanData({ data: val });
      }
    }
    return masked;
  }
  return data;
}

export interface ILangfuseAdapter {
  isConfigured(): boolean;
  recordObservation(input: RecordAITraceInput): string;
  flush(): Promise<void>;
  shutdown(): Promise<void>;
}

export class LangfuseTelemetryAdapter implements ILangfuseAdapter {
  private initialized = false;
  private enabled = false;
  private client: LangfuseClient | null = null;
  private spanProcessor: LangfuseSpanProcessor | null = null;
  private tracerProvider: NodeTracerProvider | null = null;

  constructor(
    private readonly configOverride?: {
      publicKey?: string;
      secretKey?: string;
      baseUrl?: string;
      environment?: string;
    }
  ) {}

  private ensureInitialized(): void {
    if (this.initialized) return;
    this.initialized = true;

    const publicKey =
      this.configOverride?.publicKey ?? env.LANGFUSE_PUBLIC_KEY;
    const secretKey =
      this.configOverride?.secretKey ?? env.LANGFUSE_SECRET_KEY;
    const baseUrl =
      this.configOverride?.baseUrl ??
      env.LANGFUSE_BASE_URL ??
      env.LANGFUSE_HOST ??
      "https://cloud.langfuse.com";
    const environment =
      this.configOverride?.environment ??
      env.LANGFUSE_TRACING_ENVIRONMENT ??
      env.NODE_ENV;

    if (!publicKey || !secretKey) {
      this.enabled = false;
      return;
    }

    try {
      this.spanProcessor = new LangfuseSpanProcessor({
        publicKey,
        secretKey,
        baseUrl,
        environment,
        timeout: 5,
        mask: maskSpanData,
      });

      this.tracerProvider = new NodeTracerProvider({
        spanProcessors: [this.spanProcessor],
      });

      setLangfuseTracerProvider(this.tracerProvider);

      this.client = new LangfuseClient({
        publicKey,
        secretKey,
        baseUrl,
        timeout: 5,
      });

      this.enabled = true;
    } catch (err) {
      console.warn(
        "[Telemetry] Failed to initialize Langfuse v6 SDK; continuing locally:",
        err instanceof Error ? err.message : "Unknown initialization error"
      );
      this.enabled = false;
      this.client = null;
      this.spanProcessor = null;
      this.tracerProvider = null;
    }
  }

  public isConfigured(): boolean {
    this.ensureInitialized();
    return this.enabled;
  }

  public getClient(): LangfuseClient | null {
    this.ensureInitialized();
    return this.client;
  }

  public recordObservation(input: RecordAITraceInput): string {
    const fallbackTraceId = crypto.randomBytes(16).toString("hex");
    this.ensureInitialized();

    if (!this.enabled) {
      return fallbackTraceId;
    }

    try {
      const workspaceId = input.traceContext?.workspaceId ?? undefined;
      const userId = input.traceContext?.userId ?? undefined;

      const safeMetadata: Record<string, string> = {
        operationType: input.operationType,
        provider: input.provider,
        promptVersion: input.promptVersion,
        outcome: input.outcome,
        fallbackUsed: String(input.fallbackUsed),
        latencyMs: String(Math.max(0, Math.round(input.latencyMs))),
      };
      if (workspaceId) safeMetadata.workspaceId = workspaceId;
      if (input.errorCategory) safeMetadata.errorCategory = input.errorCategory;
      if (input.confidenceScore !== undefined && input.confidenceScore !== null) {
        safeMetadata.confidenceScore = String(input.confidenceScore);
      }
      if (input.metadata) {
        for (const [k, v] of Object.entries(input.metadata)) {
          if (v !== undefined && v !== null) {
            safeMetadata[k] = String(v);
          }
        }
      }

      const level =
        input.outcome === "ERROR"
          ? ("ERROR" as const)
          : input.fallbackUsed || input.outcome === "UNAVAILABLE"
            ? ("WARNING" as const)
            : ("DEFAULT" as const);

      const observationName = `flowzen.${input.operationType}`;
      let recordedTraceId = fallbackTraceId;

      propagateAttributes(
        {
          userId,
          sessionId: workspaceId,
          tags: [
            `op:${input.operationType}`,
            `provider:${input.provider}`,
            `outcome:${input.outcome}`,
          ],
          metadata: safeMetadata,
        },
        () => {
          const baseAttrs = {
            level,
            statusMessage: input.errorCategory ?? undefined,
            version: input.promptVersion,
            metadata: safeMetadata,
          };

          if (
            input.operationType === "embedding" &&
            input.provider === "gemini"
          ) {
            const obs = startObservation(
              observationName,
              {
                ...baseAttrs,
                model: input.modelUsed,
                usageDetails:
                  input.totalTokens && input.totalTokens > 0
                    ? { total: input.totalTokens }
                    : undefined,
              },
              { asType: "embedding" }
            );
            recordedTraceId = obs.traceId || fallbackTraceId;
            obs.end();
          } else if (
            (input.operationType === "smart_capture" ||
              input.operationType === "decompose") &&
            input.provider === "gemini"
          ) {
            const usageDetails: Record<string, number> | undefined =
              input.totalTokens && input.totalTokens > 0
                ? {
                    total: input.totalTokens,
                    ...(input.inputTokens !== undefined
                      ? { input: input.inputTokens }
                      : {}),
                    ...(input.outputTokens !== undefined
                      ? { output: input.outputTokens }
                      : {}),
                  }
                : undefined;

            const obs = startObservation(
              observationName,
              {
                ...baseAttrs,
                model: input.modelUsed,
                usageDetails,
              },
              { asType: "generation" }
            );
            recordedTraceId = obs.traceId || fallbackTraceId;
            obs.end();
          } else if (input.operationType === "duplicate_check") {
            const obs = startObservation(
              observationName,
              baseAttrs,
              { asType: "retriever" }
            );
            recordedTraceId = obs.traceId || fallbackTraceId;
            obs.end();
          } else {
            const obs = startObservation(observationName, baseAttrs, {
              asType: "span",
            });
            recordedTraceId = obs.traceId || fallbackTraceId;
            obs.end();
          }
        }
      );

      return recordedTraceId;
    } catch (err) {
      console.warn(
        "[Telemetry] Langfuse observation failed; continuing safely:",
        err instanceof Error ? err.message : "Unknown observation error"
      );
      return fallbackTraceId;
    }
  }

  public async flush(): Promise<void> {
    try {
      if (this.spanProcessor) {
        await this.spanProcessor.forceFlush();
      }
      if (this.client) {
        await this.client.flush();
      }
    } catch (err) {
      console.warn(
        "[Telemetry] Langfuse flush warning:",
        err instanceof Error ? err.message : "Unknown flush error"
      );
    }
  }

  public async shutdown(): Promise<void> {
    try {
      if (this.tracerProvider) {
        await this.tracerProvider.shutdown();
      }
      if (this.client) {
        await this.client.shutdown();
      }
    } catch (err) {
      console.warn(
        "[Telemetry] Langfuse shutdown warning:",
        err instanceof Error ? err.message : "Unknown shutdown error"
      );
    } finally {
      setLangfuseTracerProvider(null);
      this.initialized = false;
      this.enabled = false;
      this.client = null;
      this.spanProcessor = null;
      this.tracerProvider = null;
    }
  }
}
