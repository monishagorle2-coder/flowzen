import { Request, Response } from "express";
import { WorkspaceService } from "./workspace.service";
import { asyncHandler } from "../../utils/asyncHandler";
import { AppError } from "../../utils/AppError";

export const createWorkspace = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError("Authentication required.", 401);
    }

    const workspace = await WorkspaceService.createWorkspace(
      req.user.id,
      req.body
    );

    res.status(201).json({
      success: true,
      data: { workspace },
    });
  }
);

export const listWorkspaces = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError("Authentication required.", 401);
    }

    const workspaces = await WorkspaceService.listUserWorkspaces(req.user.id);

    res.status(200).json({
      success: true,
      data: { workspaces },
    });
  }
);

export const getWorkspace = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError("Authentication required.", 401);
    }

    const workspace = await WorkspaceService.getWorkspaceById(
      req.params.workspaceId,
      req.user.id
    );

    res.status(200).json({
      success: true,
      data: { workspace },
    });
  }
);
