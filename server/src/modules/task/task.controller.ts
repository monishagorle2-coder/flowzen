import { Request, Response } from "express";
import { TaskService } from "./task.service";
import { asyncHandler } from "../../utils/asyncHandler";
import { AppError } from "../../utils/AppError";
import { getSocketService } from "../../sockets";
import { EmbeddingService } from "../ai/embedding.service";
import {
  DuplicateCheckInput,
  duplicateCheckResponseDataSchema,
} from "./task.schema";
import { DuplicateDetectionService } from "../ai/duplicate-detection.service";

export const createTask = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError("Authentication required.", 401);
    }

    const task = await TaskService.createTask(
      req.params.workspaceId,
      req.user.id,
      req.body
    );

    // Broadcast real-time task creation after successful transaction commit
    try {
      await getSocketService().emitTaskCreated(req.params.workspaceId, { task });
    } catch (err) {
      console.error("[Socket] Failed to publish task:created event:", err);
    }

    // Asynchronously schedule embedding generation post-commit (non-blocking)
    const ownerUserId = req.user.id;
    setImmediate(() => {
      EmbeddingService.syncTaskEmbedding(
        task.id,
        req.params.workspaceId,
        undefined,
        undefined,
        undefined,
        { userId: ownerUserId }
      ).catch((err) =>
        console.error("[EmbeddingService] Creation sync error:", err)
      );
    });

    res.status(201).json({
      success: true,
      data: { task },
    });
  }
);

export const listTasks = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError("Authentication required.", 401);
    }

    const result = await TaskService.listTasks(
      req.params.workspaceId,
      req.query as any
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  }
);

export const getTask = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError("Authentication required.", 401);
    }

    const task = await TaskService.getTaskById(
      req.params.workspaceId,
      req.params.taskId
    );

    res.status(200).json({
      success: true,
      data: { task },
    });
  }
);

export const updateTask = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError("Authentication required.", 401);
    }
    if (!req.workspaceMembership) {
      throw new AppError("Workspace membership required.", 403);
    }

    const result = await TaskService.updateTask(
      req.params.workspaceId,
      req.params.taskId,
      req.user.id,
      req.workspaceMembership.role,
      req.body
    );

    // Broadcast real-time task update / status transition after successful commit
    try {
      if (result.action === "STATUS_CHANGED") {
        await getSocketService().emitTaskStatusChanged(req.params.workspaceId, {
          task: result.task,
          fromStatus: result.fromStatus,
          toStatus: result.toStatus,
        });
      } else {
        await getSocketService().emitTaskUpdated(req.params.workspaceId, {
          task: result.task,
        });
      }
    } catch (err) {
      console.error("[Socket] Failed to publish task update event:", err);
    }

    // Asynchronously schedule embedding regeneration only if title or description was updated
    if (req.body.title !== undefined || req.body.description !== undefined) {
      const updaterUserId = req.user.id;
      setImmediate(() => {
        EmbeddingService.syncTaskEmbedding(
          result.task.id,
          req.params.workspaceId,
          undefined,
          undefined,
          undefined,
          { userId: updaterUserId }
        ).catch((err) =>
          console.error("[EmbeddingService] Update sync error:", err)
        );
      });
    }

    res.status(200).json({
      success: true,
      data: { task: result.task },
    });
  }
);

export const deleteTask = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError("Authentication required.", 401);
    }
    if (!req.workspaceMembership) {
      throw new AppError("Workspace membership required.", 403);
    }

    await TaskService.deleteTask(
      req.params.workspaceId,
      req.params.taskId,
      req.user.id,
      req.workspaceMembership.role
    );

    // Broadcast real-time task deletion after successful commit
    try {
      await getSocketService().emitTaskDeleted(req.params.workspaceId, {
        taskId: req.params.taskId,
        workspaceId: req.params.workspaceId,
      });
    } catch (err) {
      console.error("[Socket] Failed to publish task:deleted event:", err);
    }

    res.status(200).json({
      success: true,
      message: "Task deleted successfully",
    });
  }
);

export const listTaskActivities = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError("Authentication required.", 401);
    }

    const result = await TaskService.listTaskActivities(
      req.params.workspaceId,
      req.params.taskId,
      req.query as any
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  }
);

export const checkTaskDuplicates = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError("Authentication required.", 401);
    }

    const { workspaceId } = req.params;
    const input: DuplicateCheckInput = req.body;

    // Establish abort controller wired to premature client socket disconnect
    const abortController = new AbortController();
    res.on("close", () => {
      // res.on("close") with !res.writableEnded accurately detects premature client abort
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    // Cancellation boundary 1: check before service execution
    if (abortController.signal.aborted || res.destroyed) {
      return;
    }

    const result = await DuplicateDetectionService.findDuplicates(
      workspaceId,
      input,
      abortController.signal,
      { userId: req.user.id }
    );

    // Cancellation boundary 4: check immediately after database retrieval completes
    if (abortController.signal.aborted || res.destroyed) {
      return;
    }

    // Validate response payload against strict Zod schema before sending
    const validatedData = duplicateCheckResponseDataSchema.parse(result);

    res.status(200).json({
      success: true,
      data: validatedData,
    });
  }
);

