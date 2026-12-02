import { Request, Response } from "express";
import { asyncHandler } from "../../utils/asyncHandler";
import { AppError } from "../../utils/AppError";
import { AIService } from "./ai.service";

/**
 * Generates structured task preview from freeform natural language prompt.
 * Non-destructive preview endpoint: guarantees 0 database writes.
 */
export const smartCapture = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError("Authentication required.", 401);
    }
    if (!req.workspaceMembership) {
      throw new AppError("Workspace membership required.", 403);
    }

    const aiService = AIService.getInstance();
    const result = await aiService.parseTaskPrompt(req.body, {
      workspaceId: req.params.workspaceId,
      userId: req.user.id,
    });

    res.status(200).json({
      success: true,
      data: {
        suggestion: result.suggestion,
        source: result.source,
        modelUsed: result.modelUsed,
        latencyMs: result.latencyMs,
      },
    });
  }
);

/**
 * Decomposes a task goal or title/description into actionable subtasks.
 * Non-destructive preview endpoint: guarantees 0 database writes.
 */
export const decompose = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError("Authentication required.", 401);
    }
    if (!req.workspaceMembership) {
      throw new AppError("Workspace membership required.", 403);
    }

    const aiService = AIService.getInstance();
    const result = await aiService.decomposeTask(req.body, {
      workspaceId: req.params.workspaceId,
      userId: req.user.id,
    });

    res.status(200).json({
      success: true,
      data: {
        subtasks: result.subtasks,
        mode: result.mode,
        source: result.source,
        modelUsed: result.modelUsed,
        latencyMs: result.latencyMs,
      },
    });
  }
);
