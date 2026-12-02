import { WorkspaceRole } from "@prisma/client";

export interface SafeWorkspace {
  id: string;
  name: string;
  description: string | null;
  ownerId: string;
  role: WorkspaceRole;
  createdAt: Date;
  updatedAt: Date;
}

export interface VerifiedWorkspaceMembership {
  id: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  joinedAt: Date;
}

declare global {
  namespace Express {
    interface Request {
      workspaceMembership?: VerifiedWorkspaceMembership;
    }
  }
}
