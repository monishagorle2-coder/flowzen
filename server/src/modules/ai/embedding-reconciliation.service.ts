import { prisma } from "../../config/prisma";
import {
  computeTaskContentHash,
  DEFAULT_EMBEDDING_DIMENSIONS,
  DEFAULT_EMBEDDING_MODEL,
  EmbeddingService,
} from "./embedding.service";
import { AIService } from "./ai.service";

export interface ReconciliationOptions {
  batchSize?: number;
  dryRun?: boolean;
  workspaceId?: string;
  aiService?: AIService;
  model?: string;
  dimensions?: number;
}

export interface ReconciliationItemReport {
  taskId: string;
  workspaceId: string;
  issue: "MISSING" | "STALE_HASH" | "MODEL_MISMATCH";
  repaired: boolean;
  error?: string;
}

export interface ReconciliationSummary {
  scannedCount: number;
  missingCount: number;
  staleCount: number;
  modelMismatchCount: number;
  repairedCount: number;
  skippedCount: number;
  failedCount: number;
  dryRun: boolean;
  details: ReconciliationItemReport[];
}

export class EmbeddingReconciliationService {
  public static readonly DEFAULT_BATCH_SIZE = 50;
  public static readonly MAX_BATCH_SIZE = 200;

  /**
   * Identifies and repairs tasks with missing, stale, or mismatched embeddings.
   * Safe, bounded, and idempotent.
   */
  public static async reconcile(
    options?: ReconciliationOptions
  ): Promise<ReconciliationSummary> {
    const rawBatchSize = options?.batchSize ?? this.DEFAULT_BATCH_SIZE;
    const batchSize = Math.max(
      1,
      Math.min(rawBatchSize, this.MAX_BATCH_SIZE)
    );
    const dryRun = options?.dryRun ?? true;
    const targetModel = options?.model ?? DEFAULT_EMBEDDING_MODEL;
    const targetDimensions =
      options?.dimensions ?? DEFAULT_EMBEDDING_DIMENSIONS;
    const workspaceId = options?.workspaceId;
    const aiService = options?.aiService;

    const summary: ReconciliationSummary = {
      scannedCount: 0,
      missingCount: 0,
      staleCount: 0,
      modelMismatchCount: 0,
      repairedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      dryRun,
      details: [],
    };

    // 1. Fetch batch of tasks including their existing embedding record
    const tasks = await prisma.task.findMany({
      where: workspaceId ? { workspaceId } : undefined,
      select: {
        id: true,
        workspaceId: true,
        title: true,
        description: true,
        embedding: {
          select: {
            id: true,
            contentHash: true,
            model: true,
            dimensions: true,
          },
        },
      },
      take: batchSize,
      orderBy: { createdAt: "desc" },
    });

    summary.scannedCount = tasks.length;

    for (const task of tasks) {
      let issue: "MISSING" | "STALE_HASH" | "MODEL_MISMATCH" | null = null;

      if (!task.embedding) {
        issue = "MISSING";
        summary.missingCount++;
      } else {
        let expectedHash: string | null = null;
        try {
          expectedHash = computeTaskContentHash(
            task.title,
            task.description,
            targetModel,
            targetDimensions
          );
        } catch {
          expectedHash = null;
        }

        if (
          task.embedding.model !== targetModel ||
          task.embedding.dimensions !== targetDimensions
        ) {
          issue = "MODEL_MISMATCH";
          summary.modelMismatchCount++;
        } else if (expectedHash && task.embedding.contentHash !== expectedHash) {
          issue = "STALE_HASH";
          summary.staleCount++;
        }
      }

      if (issue) {
        if (dryRun) {
          summary.details.push({
            taskId: task.id,
            workspaceId: task.workspaceId,
            issue,
            repaired: false,
          });
        } else {
          try {
            const syncResult = await EmbeddingService.syncTaskEmbedding(
              task.id,
              task.workspaceId,
              aiService,
              targetModel,
              targetDimensions
            );

            if (syncResult.status === "PERSISTED") {
              summary.repairedCount++;
              summary.details.push({
                taskId: task.id,
                workspaceId: task.workspaceId,
                issue,
                repaired: true,
              });
            } else {
              summary.failedCount++;
              summary.details.push({
                taskId: task.id,
                workspaceId: task.workspaceId,
                issue,
                repaired: false,
                error: syncResult.reason || syncResult.status,
              });
            }
          } catch (err: any) {
            summary.failedCount++;
            summary.details.push({
              taskId: task.id,
              workspaceId: task.workspaceId,
              issue,
              repaired: false,
              error: err?.message || String(err),
            });
          }
        }
      } else {
        summary.skippedCount++;
      }
    }

    return summary;
  }
}
