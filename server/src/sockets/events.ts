import { TaskStatus } from "@prisma/client";
import { SafeTask } from "../modules/task/task.types";
import { SafeUser } from "../modules/auth/auth.types";
import { AITracePayload } from "../modules/telemetry/telemetry.types";

export interface TaskCreatedPayload {
  task: SafeTask;
}

export interface TaskUpdatedPayload {
  task: SafeTask;
}

export interface TaskStatusChangedPayload {
  task: SafeTask;
  fromStatus: TaskStatus;
  toStatus: TaskStatus;
}

export interface TaskDeletedPayload {
  taskId: string;
  workspaceId: string;
}

export interface WorkspaceErrorPayload {
  message: string;
  code?: string;
}

export interface JoinWorkspacePayload {
  workspaceId: string;
}

export interface LeaveWorkspacePayload {
  workspaceId: string;
}

export interface ServerToClientEvents {
  "task:created": (payload: TaskCreatedPayload) => void;
  "task:updated": (payload: TaskUpdatedPayload) => void;
  "task:statusChanged": (payload: TaskStatusChangedPayload) => void;
  "task:deleted": (payload: TaskDeletedPayload) => void;
  "ai:trace": (payload: AITracePayload) => void;
  "workspace:error": (payload: WorkspaceErrorPayload) => void;
}

export interface ClientToServerEvents {
  "join:workspace": (
    payload: JoinWorkspacePayload,
    callback?: (response: { success: boolean; error?: string; workspaceId?: string }) => void
  ) => void;
  "leave:workspace": (
    payload: LeaveWorkspacePayload,
    callback?: (response: { success: boolean; workspaceId?: string }) => void
  ) => void;
}

export interface InterServerEvents {
  ping: () => void;
}

export interface SocketData {
  user: SafeUser;
}
