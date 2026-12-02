export type WorkspaceRole = "OWNER" | "ADMIN" | "MEMBER";

export interface SafeWorkspace {
  id: string;
  name: string;
  description: string | null;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  role?: WorkspaceRole;
}

export interface WorkspaceResponse {
  success: boolean;
  data: {
    workspace: SafeWorkspace;
  };
}

export interface WorkspaceListResponse {
  success: boolean;
  data: {
    workspaces: SafeWorkspace[];
  };
}
