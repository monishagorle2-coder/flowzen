import crypto from "node:crypto";
import { prisma } from "../../config/prisma";
import { getSocketService } from "../../sockets";
import {
  ILangfuseAdapter,
  LangfuseTelemetryAdapter,
  redactSensitiveString,
} from "./langfuse.client";
import {
  AIExecutionOutcome,
  AIOperationType,
  AIProviderType,
  AITracePayload,
  RecordAITraceInput,
  SafeMetadataValue,
} from "./telemetry.types";

const SENSITIVE_KEY_REGEX =
  /api[_-]?key|secret|token|cookie|jwt|auth|password|prompt|raw|title|description|email/i;

export class TelemetryService {
  private static langfuseAdapter: ILangfuseAdapter =
    new LangfuseTelemetryAdapter();
  private static pendingTraces: Set<Promise<unknown>> = new Set();

  public static setLangfuseAdapterForTesting(
    adapter: ILangfuseAdapter | null
  ): void {
    this.langfuseAdapter = adapter ?? new LangfuseTelemetryAdapter();
  }

  public static getLangfuseAdapter(): ILangfuseAdapter {
    return this.langfuseAdapter;
  }

  public static sanitizeErrorCategory(
    category?: string | null
  ): string | null {
    if (!category || typeof category !== "string") return null;
    const redacted = redactSensitiveString(category.trim());
    const normalized = redacted
      .replace(/[^A-Za-z0-9_.\-: ]+/g, "_")
      .slice(0, 64)
      .trim();
    return normalized.length > 0 ? normalized : null;
  }

  public static sanitizeMetadata(
    metadata?: Record<string, SafeMetadataValue>
  ): Record<string, SafeMetadataValue> | undefined {
    if (!metadata) return undefined;
    const safe: Record<string, SafeMetadataValue> = {};
    for (const [key, val] of Object.entries(metadata)) {
      if (SENSITIVE_KEY_REGEX.test(key)) {
        continue;
      }
      if (typeof val === "string") {
        safe[key] = redactSensitiveString(val).slice(0, 128);
      } else if (
        typeof val === "number" ||
        typeof val === "boolean" ||
        val === null
      ) {
        safe[key] = val;
      }
    }
    return Object.keys(safe).length > 0 ? safe : undefined;
  }

  /**
   * Non-blocking trace entrypoint for request paths and background AI operations.
   * Returns synchronously while tracking the async promise for deterministic test/shutdown flushing.
   */
  public static recordTraceNonBlocking(input: RecordAITraceInput): void {
    const promise = Promise.resolve()
      .then(() => this.recordTrace(input))
      .catch(() => null);
    this.pendingTraces.add(promise);
    promise.finally(() => {
      this.pendingTraces.delete(promise);
    });
  }

  public static async flushPending(): Promise<void> {
    while (this.pendingTraces.size > 0) {
      const batch = Array.from(this.pendingTraces);
      await Promise.allSettled(batch);
    }
  }

  /**
   * Records a single sanitized AI execution trace:
   * 1. Emits Langfuse observation (non-blocking, failure-tolerant, skipped when unconfigured).
   * 2. Persists AITraceLog summary row in PostgreSQL.
   * 3. Emits workspace-scoped `ai:trace` Socket.io event to authorized members.
   *
   * Never throws or breaks core AI/task workflows.
   */
  public static async recordTrace(
    input: RecordAITraceInput
  ): Promise<AITracePayload | null> {
    const workspaceId = input.traceContext?.workspaceId ?? null;
    const userId = input.traceContext?.userId ?? null;
    const latencyMs = Math.max(0, Math.round(input.latencyMs || 0));
    const totalTokens = Math.max(0, Math.round(input.totalTokens ?? 0));
    const errorCategory = this.sanitizeErrorCategory(input.errorCategory);
    const safeMetadata = this.sanitizeMetadata(input.metadata);
    const modelUsed = redactSensitiveString(
      (input.modelUsed || "unknown").slice(0, 100)
    );
    const promptVersion = redactSensitiveString(
      (input.promptVersion || "unknown").slice(0, 100)
    );
    const confidenceScore =
      typeof input.confidenceScore === "number" &&
      Number.isFinite(input.confidenceScore)
        ? Number(input.confidenceScore.toFixed(4))
        : null;
    const similarityScore =
      typeof input.similarityScore === "number" &&
      Number.isFinite(input.similarityScore)
        ? Number(input.similarityScore.toFixed(4))
        : confidenceScore;

    // 1. Record Langfuse observation safely (falls back to local 32-hex traceId)
    let traceId: string;
    try {
      traceId = this.langfuseAdapter.recordObservation({
        ...input,
        modelUsed,
        promptVersion,
        latencyMs,
        totalTokens,
        confidenceScore,
        errorCategory,
        metadata: safeMetadata,
      });
    } catch (err) {
      console.warn(
        "[TelemetryService] Langfuse recording skipped due to error:",
        err instanceof Error ? err.message : "Unknown error"
      );
      traceId = crypto.randomBytes(16).toString("hex");
    }

    // 2. Persist summary in PostgreSQL AITraceLog (failure-tolerant)
    let persistedId = `local_${crypto.randomBytes(8).toString("hex")}`;
    let createdAt = new Date();

    try {
      const created = await prisma.aITraceLog.create({
        data: {
          userId,
          workspaceId,
          promptVersion,
          modelUsed,
          latencyMs,
          totalTokens,
          confidenceScore,
          fallbackUsed: Boolean(input.fallbackUsed),
          operationType: input.operationType,
          traceId,
          errorCategory,
        },
        select: {
          id: true,
          createdAt: true,
        },
      });
      persistedId = created.id;
      createdAt = created.createdAt;
    } catch (err: any) {
      // Suppress expected teardown noise when an async test deletes workspace/user mid-flight
      const code = err?.code;
      const msg = String(err?.message || err);
      const isTeardownRace =
        code === "P2003" ||
        code === "P2025" ||
        /Engine is not yet connected|Client has already been disconnected/i.test(
          msg
        );
      if (!isTeardownRace) {
        console.error(
          "[TelemetryService] Failed to persist AITraceLog:",
          redactSensitiveString(msg)
        );
      }
    }

    const payload: AITracePayload = {
      id: persistedId,
      traceId,
      workspaceId,
      userId,
      operationType: input.operationType,
      provider: input.provider,
      modelUsed,
      promptVersion,
      latencyMs,
      totalTokens,
      confidenceScore,
      similarityScore,
      fallbackUsed: Boolean(input.fallbackUsed),
      outcome: input.outcome,
      errorCategory,
      createdAt: createdAt.toISOString(),
    };

    // 3. Emit workspace-scoped realtime ai:trace event (authorized room members only)
    if (workspaceId) {
      try {
        await getSocketService().emitAITrace(workspaceId, payload);
      } catch (err) {
        console.warn(
          "[TelemetryService] Failed to emit ai:trace socket event:",
          err instanceof Error ? err.message : "Unknown socket error"
        );
      }
    }

    return payload;
  }

  /**
   * Lists recent AI execution trace logs strictly scoped to the workspace.
   */
  public static async listWorkspaceTraces(
    workspaceId: string,
    limit: number = 25
  ): Promise<AITracePayload[]> {
    const safeLimit = Math.max(1, Math.min(limit, 50));
    const rows = await prisma.aITraceLog.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      take: safeLimit,
      select: {
        id: true,
        traceId: true,
        workspaceId: true,
        userId: true,
        operationType: true,
        modelUsed: true,
        promptVersion: true,
        latencyMs: true,
        totalTokens: true,
        confidenceScore: true,
        fallbackUsed: true,
        errorCategory: true,
        createdAt: true,
      },
    });

    return rows.map((row) => {
      const opType = (row.operationType || "smart_capture") as AIOperationType;
      const provider = inferProvider(opType, row.modelUsed);
      const outcome = inferOutcome(row.fallbackUsed, row.errorCategory, provider);

      return {
        id: row.id,
        traceId: row.traceId || row.id,
        workspaceId: row.workspaceId,
        userId: row.userId,
        operationType: opType,
        provider,
        modelUsed: row.modelUsed,
        promptVersion: row.promptVersion,
        latencyMs: row.latencyMs,
        totalTokens: row.totalTokens,
        confidenceScore: row.confidenceScore,
        similarityScore:
          opType === "duplicate_check" ? row.confidenceScore : null,
        fallbackUsed: row.fallbackUsed,
        outcome,
        errorCategory: row.errorCategory,
        createdAt: row.createdAt.toISOString(),
      };
    });
  }
}

function inferProvider(
  operationType: AIOperationType,
  modelUsed: string
): AIProviderType {
  if (modelUsed === "deterministic-parser") return "deterministic";
  if (modelUsed === "lexical-only") return "lexical";
  if (operationType === "duplicate_check") return "hybrid";
  return "gemini";
}

function inferOutcome(
  fallbackUsed: boolean,
  errorCategory: string | null,
  provider: AIProviderType
): AIExecutionOutcome {
  if (errorCategory === "ABORTED") return "ABORTED";
  if (fallbackUsed) return "FALLBACK";
  if (provider === "deterministic" || provider === "lexical") return "FALLBACK";
  if (errorCategory) return "UNAVAILABLE";
  return "SUCCESS";
}
