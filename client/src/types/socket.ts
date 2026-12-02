import { SafeTask, TaskStatus } from "./task";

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

export type AIOperationType =
  | "smart_capture"
  | "decompose"
  | "embedding"
  | "duplicate_check";

export type AIProviderType =
  | "gemini"
  | "deterministic"
  | "hybrid"
  | "lexical";

export type AIExecutionOutcome =
  | "SUCCESS"
  | "FALLBACK"
  | "UNAVAILABLE"
  | "ERROR"
  | "ABORTED";

export interface AITracePayload {
  id: string;
  traceId: string;
  workspaceId: string | null;
  userId: string | null;
  operationType: AIOperationType;
  provider: AIProviderType;
  modelUsed: string;
  promptVersion: string;
  latencyMs: number;
  totalTokens: number;
  confidenceScore: number | null;
  similarityScore: number | null;
  fallbackUsed: boolean;
  outcome: AIExecutionOutcome;
  errorCategory: string | null;
  createdAt: string;
}
