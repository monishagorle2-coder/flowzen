import { Request, Response, NextFunction, RequestHandler } from "express";
import { WorkspaceRole } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";

const ROLE_HIERARCHY: Record<WorkspaceRole, number> = {
  MEMBER: 1,
  ADMIN: 2,
  OWNER: 3,
};

/**
 * Middleware that verifies the authenticated user is an active member
 * of the workspace specified in req.params.workspaceId.
 * Attaches the verified database membership to req.workspaceMembership.
 * Returns 404 if the workspace does not exist or user is not a member.
 */
export const requireWorkspaceMember = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      return next(new AppError("Authentication required. Please log in.", 401));
    }

    const { workspaceId } = req.params;
    if (
      !workspaceId ||
      typeof workspaceId !== "string" ||
      workspaceId.trim() === ""
    ) {
      return next(new AppError("Workspace ID is required.", 400));
    }

    const membership = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: workspaceId.trim(),
          userId: req.user.id,
        },
      },
      select: {
        id: true,
        workspaceId: true,
        userId: true,
        role: true,
        joinedAt: true,
      },
    });

    if (!membership) {
      // 404 prevents leaking workspace existence to non-members
      return next(new AppError("Workspace not found", 404));
    }

    req.workspaceMembership = membership;
    next();
  }
);

/**
 * Middleware factory that enforces role requirements for a workspace.
 * Requires requireWorkspaceMember to be executed prior in the middleware chain.
 * Compares the user's database role against required role hierarchy or allowed list.
 */
export const requireWorkspaceRole = (
  roleOrRoles: WorkspaceRole | WorkspaceRole[]
): RequestHandler => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AppError("Authentication required. Please log in.", 401));
    }

    const membership = req.workspaceMembership;
    if (!membership) {
      return next(
        new AppError(
          "Workspace membership required before role verification.",
          500
        )
      );
    }

    let isAuthorized = false;

    if (Array.isArray(roleOrRoles)) {
      isAuthorized = roleOrRoles.includes(membership.role);
    } else {
      const userRoleWeight = ROLE_HIERARCHY[membership.role] || 0;
      const requiredRoleWeight = ROLE_HIERARCHY[roleOrRoles] || 0;
      isAuthorized = userRoleWeight >= requiredRoleWeight;
    }

    if (!isAuthorized) {
      return next(
        new AppError(
          "You do not have permission to perform this action in this workspace.",
          403
        )
      );
    }

    next();
  };
};
