import { Prisma } from "@prisma/client";
import cuid from "cuid";
import crypto from "node:crypto";
import { prisma } from "../../config/prisma";
import { AIService } from "./ai.service";

export const EMBEDDING_NORMALIZATION_VERSION = "v1";
export const DEFAULT_EMBEDDING_MODEL = "gemini-embedding-001";
export const DEFAULT_EMBEDDING_DIMENSIONS = 768;
export const MAX_EMBEDDING_INPUT_CHARS = 8000;

export class EmbeddingInputLengthError extends Error {
  public readonly length: number;
  public readonly maxLength: number;

  constructor(length: number, maxLength: number = MAX_EMBEDDING_INPUT_CHARS) {
    super(
      `Canonical embedding content exceeds maximum allowed length of ${maxLength} characters (received ${length})`
    );
    this.name = "EmbeddingInputLengthError";
    this.length = length;
    this.maxLength = maxLength;
  }
}

export interface CASPersistResult {
  status: "PERSISTED" | "DISCARDED_TASK_DELETED" | "DISCARDED_STALE_HASH";
  contentHash?: string;
  embeddingId?: string;
}

export interface SyncEmbeddingResult {
  status:
    | "PERSISTED"
    | "SKIPPED_ALREADY_CURRENT"
    | "SKIPPED_TASK_NOT_FOUND"
    | "DISCARDED_TASK_DELETED"
    | "DISCARDED_STALE_HASH"
    | "UNAVAILABLE"
    | "ERROR";
  contentHash?: string;
  reason?: string;
}

/**
 * Builds the canonical text representation of a task for embedding generation.
 * Enforces the approved canonical template: "title: ...\ndescription: ..."
 * Trims leading/trailing whitespace and strictly bounds output to 8,000 characters.
 */
export function buildCanonicalEmbeddingContent(
  title: string,
  description?: string | null
): string {
  const cleanTitle = (title || "").trim();
  const cleanDesc = (description || "").trim();
  const rawCanonical = `title: ${cleanTitle}\ndescription: ${cleanDesc}`;
  if (rawCanonical.length > MAX_EMBEDDING_INPUT_CHARS) {
    throw new EmbeddingInputLengthError(rawCanonical.length);
  }
  return rawCanonical;
}

/**
 * Computes a deterministic SHA-256 content hash incorporating:
 * - normalization version ("v1")
 * - model identifier (e.g. "gemini-embedding-001")
 * - dimensionality (768)
 * - canonical bounded task content
 */
export function computeTaskContentHash(
  title: string,
  description: string | null | undefined,
  model: string = DEFAULT_EMBEDDING_MODEL,
  dimensions: number = DEFAULT_EMBEDDING_DIMENSIONS
): string {
  const canonical = buildCanonicalEmbeddingContent(title, description);
  const payload = `${EMBEDDING_NORMALIZATION_VERSION}:${model}:${dimensions}:${canonical}`;
  return crypto.createHash("sha256").update(payload).digest("hex");
}

/**
 * Validates that an embedding array contains exactly the expected number
 * of finite numeric components. Rejects NaN, Infinity, null, and non-numbers.
 */
export function validateEmbeddingVector(
  embedding: unknown,
  expectedDimensions: number = DEFAULT_EMBEDDING_DIMENSIONS
): embedding is number[] {
  if (!Array.isArray(embedding)) return false;
  if (embedding.length !== expectedDimensions) return false;
  for (let i = 0; i < embedding.length; i++) {
    const v = embedding[i];
    if (typeof v !== "number" || !Number.isFinite(v)) {
      return false;
    }
  }
  return true;
}

/**
 * Internal transaction worker for CAS persistence.
 * Executes the locked read, hash verification, and parameterized vector upsert
 * within an existing Prisma transaction client (tx).
 *
 * Scoped strictly to the provided workspaceId and taskId.
 * Internal module/test export only; never exposed as a public HTTP endpoint.
 */
export async function persistTaskEmbeddingCASInTransaction(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  taskId: string,
  jobContentHash: string,
  embedding: number[],
  model: string = DEFAULT_EMBEDDING_MODEL,
  dimensions: number = DEFAULT_EMBEDDING_DIMENSIONS
): Promise<CASPersistResult> {
  // 1. Acquire an exclusive row lock on the task row inside tx, scoped by taskId and workspaceId
  const lockedTasks = await tx.$queryRaw<
    Array<{
      id: string;
      workspaceId: string;
      title: string;
      description: string | null;
    }>
  >`
    SELECT "id", "workspaceId", "title", "description"
    FROM "tasks"
    WHERE "id" = ${taskId} AND "workspaceId" = ${workspaceId}
    FOR UPDATE
  `;

  if (!lockedTasks || lockedTasks.length === 0) {
    return { status: "DISCARDED_TASK_DELETED" };
  }

  const currentTask = lockedTasks[0];

  // 2. Recompute content hash from locked row
  const currentHash = computeTaskContentHash(
    currentTask.title,
    currentTask.description,
    model,
    dimensions
  );

  if (currentHash !== jobContentHash) {
    return { status: "DISCARDED_STALE_HASH" };
  }

  // 3. Defense-in-depth vector validation before persistence
  if (!validateEmbeddingVector(embedding, dimensions)) {
    throw new Error(
      `Invalid embedding vector: must contain exactly ${dimensions} finite numbers`
    );
  }

  // 4. Assemble validated 768-dim float vector literal
  const vectorLiteral = `[${embedding.join(",")}]`;
  const id = cuid();
  const now = new Date();

  // 5. Parameterized upsert supplying all required columns including updatedAt
  await tx.$executeRaw`
    INSERT INTO "task_embeddings" (
      "id", "taskId", "contentHash", "embedding", "model", "dimensions", "createdAt", "updatedAt"
    )
    VALUES (
      ${id},
      ${taskId},
      ${jobContentHash},
      ${vectorLiteral}::vector,
      ${model},
      ${dimensions},
      ${now},
      ${now}
    )
    ON CONFLICT ("taskId")
    DO UPDATE SET
      "contentHash" = EXCLUDED."contentHash",
      "embedding" = EXCLUDED."embedding",
      "model" = EXCLUDED."model",
      "dimensions" = EXCLUDED."dimensions",
      "updatedAt" = EXCLUDED."updatedAt"
  `;

  return { status: "PERSISTED", contentHash: jobContentHash, embeddingId: id };
}

/**
 * Public service method for CAS persistence.
 * Opens its own Prisma transaction and delegates to the internal worker.
 */
export async function persistTaskEmbeddingCAS(
  workspaceId: string,
  taskId: string,
  jobContentHash: string,
  embedding: number[],
  model: string = DEFAULT_EMBEDDING_MODEL,
  dimensions: number = DEFAULT_EMBEDDING_DIMENSIONS
): Promise<CASPersistResult> {
  return prisma.$transaction(
    (tx) =>
      persistTaskEmbeddingCASInTransaction(
        tx,
        workspaceId,
        taskId,
        jobContentHash,
        embedding,
        model,
        dimensions
      ),
    { maxWait: 5000, timeout: 10000 }
  );
}

export class EmbeddingService {
  /**
   * Synchronizes embedding for a given task:
   * 1. Reads current task state outside transactions.
   * 2. Computes canonical content and SHA-256 hash.
   * 3. Skips remote API call if existing embedding matches hash.
   * 4. Generates embedding via decoupled AIService.
   * 5. Atomically persists via row-locked CAS.
   *
   * Never throws uncaught errors to prevent breaking background callers.
   */
  public static async syncTaskEmbedding(
    taskId: string,
    workspaceId: string,
    aiService?: AIService,
    model: string = DEFAULT_EMBEDDING_MODEL,
    dimensions: number = DEFAULT_EMBEDDING_DIMENSIONS,
    traceContext?: { userId?: string | null }
  ): Promise<SyncEmbeddingResult> {
    try {
      // 1. Read task content outside any transaction
      const task = await prisma.task.findFirst({
        where: { id: taskId, workspaceId },
        select: { id: true, workspaceId: true, title: true, description: true },
      });

      if (!task) {
        return { status: "SKIPPED_TASK_NOT_FOUND" };
      }

      // 2. Validate canonical content and strictly reject oversized input (>8,000 chars)
      let canonicalInput: string;
      try {
        canonicalInput = buildCanonicalEmbeddingContent(
          task.title,
          task.description
        );
      } catch (err: any) {
        if (
          err instanceof EmbeddingInputLengthError ||
          err?.name === "EmbeddingInputLengthError"
        ) {
          return {
            status: "UNAVAILABLE",
            reason: err.message,
          };
        }
        throw err;
      }

      // 3. Compute hash from validated canonical content
      const payload = `${EMBEDDING_NORMALIZATION_VERSION}:${model}:${dimensions}:${canonicalInput}`;
      const jobContentHash = crypto
        .createHash("sha256")
        .update(payload)
        .digest("hex");

      // 4. Check if stored embedding is already current
      const existing = await prisma.taskEmbedding.findUnique({
        where: { taskId },
        select: { contentHash: true, model: true, dimensions: true },
      });

      if (
        existing &&
        existing.contentHash === jobContentHash &&
        existing.model === model &&
        existing.dimensions === dimensions
      ) {
        return {
          status: "SKIPPED_ALREADY_CURRENT",
          contentHash: jobContentHash,
        };
      }

      // 5. Generate embedding via AIService (outside DB transactions)
      const service = aiService || AIService.getInstance();
      const aiResult = await service.generateTaskEmbedding(canonicalInput, {
        traceContext: {
          workspaceId,
          userId: traceContext?.userId ?? null,
          taskId,
        },
      });

      if (aiResult.status !== "SUCCESS") {
        return {
          status: "UNAVAILABLE",
          reason: aiResult.reason || "AI embedding provider returned unavailable",
        };
      }

      // 5. Atomic compare-and-set persistence
      const casResult = await persistTaskEmbeddingCAS(
        workspaceId,
        taskId,
        jobContentHash,
        aiResult.embedding,
        model,
        dimensions
      );

      return casResult;
    } catch (err: any) {
      console.error("[EmbeddingService] Background sync error:", err?.message || err);
      return {
        status: "ERROR",
        reason: err?.message || "Internal embedding sync error",
      };
    }
  }

  public static async persistTaskEmbeddingCAS(
    workspaceId: string,
    taskId: string,
    jobContentHash: string,
    embedding: number[],
    model: string = DEFAULT_EMBEDDING_MODEL,
    dimensions: number = DEFAULT_EMBEDDING_DIMENSIONS
  ): Promise<CASPersistResult> {
    return persistTaskEmbeddingCAS(
      workspaceId,
      taskId,
      jobContentHash,
      embedding,
      model,
      dimensions
    );
  }

  public static async persistTaskEmbeddingCASInTransaction(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    taskId: string,
    jobContentHash: string,
    embedding: number[],
    model: string = DEFAULT_EMBEDDING_MODEL,
    dimensions: number = DEFAULT_EMBEDDING_DIMENSIONS
  ): Promise<CASPersistResult> {
    return persistTaskEmbeddingCASInTransaction(
      tx,
      workspaceId,
      taskId,
      jobContentHash,
      embedding,
      model,
      dimensions
    );
  }
}
