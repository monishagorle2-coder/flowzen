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

export interface AITraceContext {
  workspaceId?: string;
  userId?: string | null;
  taskId?: string | null;
  requestId?: string;
}

export interface AIUsageMetrics {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export type SafeMetadataValue = string | number | boolean | null;

export interface RecordAITraceInput {
  traceContext?: AITraceContext;
  operationType: AIOperationType;
  provider: AIProviderType;
  modelUsed: string;
  promptVersion: string;
  latencyMs: number;
  totalTokens?: number;
  inputTokens?: number;
  outputTokens?: number;
  confidenceScore?: number | null;
  similarityScore?: number | null;
  fallbackUsed: boolean;
  outcome: AIExecutionOutcome;
  errorCategory?: string | null;
  metadata?: Record<string, SafeMetadataValue>;
}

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
