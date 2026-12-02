import { Request, Response } from "express";
import { z } from "zod";
import { AppError } from "../../utils/AppError";
import { asyncHandler } from "../../utils/asyncHandler";
import { TelemetryService } from "./telemetry.service";

const listTracesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional().default(25),
});

export const listWorkspaceTraces = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError("Authentication required.", 401);
    }
    if (!req.workspaceMembership) {
      throw new AppError("Workspace membership required.", 403);
    }

    const parsed = listTracesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError("Invalid trace query limit (must be 1-50).", 400);
    }

    const traces = await TelemetryService.listWorkspaceTraces(
      req.params.workspaceId,
      parsed.data.limit
    );

    res.status(200).json({
      success: true,
      data: {
        traces,
      },
    });
  }
);
