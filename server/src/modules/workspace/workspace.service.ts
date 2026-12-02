import { WorkspaceRole } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError } from "../../utils/AppError";
import { CreateWorkspaceInput } from "./workspace.schema";
import { SafeWorkspace } from "./workspace.types";

export class WorkspaceService {
  /**
   * Creates a new workspace and sets the creator as the initial OWNER
   * within an atomic database transaction.
   */
  static async createWorkspace(
    userId: string,
    input: CreateWorkspaceInput
  ): Promise<SafeWorkspace> {
    return prisma.$transaction(
      async (tx) => {
        const workspace = await tx.workspace.create({
          data: {
            name: input.name,
            description: input.description || null,
            ownerId: userId,
          },
          select: {
            id: true,
            name: true,
            description: true,
            ownerId: true,
            createdAt: true,
            updatedAt: true,
          },
        });

        await tx.workspaceMember.create({
          data: {
            workspaceId: workspace.id,
            userId,
            role: WorkspaceRole.OWNER,
          },
        });

        return {
          ...workspace,
          role: WorkspaceRole.OWNER,
        };
      },
      { maxWait: 10000, timeout: 20000 }
    );
  }

  /**
   * Lists all workspaces for which the authenticated user has an active membership.
   */
  static async listUserWorkspaces(userId: string): Promise<SafeWorkspace[]> {
    const memberships = await prisma.workspaceMember.findMany({
      where: { userId },
      select: {
        role: true,
        joinedAt: true,
        workspace: {
          select: {
            id: true,
            name: true,
            description: true,
            ownerId: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
      orderBy: {
        workspace: {
          createdAt: "desc",
        },
      },
    });

    return memberships.map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      description: m.workspace.description,
      ownerId: m.workspace.ownerId,
      role: m.role,
      createdAt: m.workspace.createdAt,
      updatedAt: m.workspace.updatedAt,
    }));
  }

  /**
   * Retrieves workspace information by ID if and only if the requesting user
   * is an authorized member. Throws a 404 if the workspace does not exist
   * or the user is not a member.
   */
  static async getWorkspaceById(
    workspaceId: string,
    userId: string
  ): Promise<SafeWorkspace> {
    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        id: true,
        name: true,
        description: true,
        ownerId: true,
        createdAt: true,
        updatedAt: true,
        members: {
          where: { userId },
          select: { role: true },
        },
      },
    });

    if (!workspace || workspace.members.length === 0) {
      throw new AppError("Workspace not found", 404);
    }

    return {
      id: workspace.id,
      name: workspace.name,
      description: workspace.description,
      ownerId: workspace.ownerId,
      role: workspace.members[0].role,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    };
  }
}
