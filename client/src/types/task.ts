export type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE";
export type TaskPriority = "LOW" | "MEDIUM" | "HIGH";

export interface SubtaskItem {
  id: string;
  title: string;
  completed: boolean;
}

export interface SafeTask {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  subtasks: SubtaskItem[];
  workspaceId: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskResponse {
  success: boolean;
  data: {
    task: SafeTask;
  };
}

export interface TaskListResponse {
  success: boolean;
  data: {
    tasks: SafeTask[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  };
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  priority?: TaskPriority;
  dueDate?: string | null;
  subtasks?: SubtaskItem[];
}

export interface UpdateTaskInput {
  title?: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string | null;
  subtasks?: SubtaskItem[];
}

export interface SmartCaptureInput {
  rawPrompt: string;
  userTimezone?: string;
  referenceDate?: string;
}

export interface SmartCaptureSuggestion {
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: "TODO";
  dueDate: string | null;
  subtasks: SubtaskItem[];
}

export interface SmartCaptureResponse {
  success: boolean;
  data: {
    suggestion: SmartCaptureSuggestion;
    source: "gemini" | "deterministic";
    modelUsed?: string;
    latencyMs: number;
  };
}

export interface DecomposeInput {
  title: string;
  description?: string | null;
  userTimezone?: string;
  referenceDate?: string;
}

export interface DecomposeResponse {
  success: boolean;
  data: {
    subtasks: SubtaskItem[];
    mode: "explicit" | "heuristic";
    source: "gemini" | "deterministic";
    modelUsed?: string;
    latencyMs: number;
  };
}

export type DuplicateMatchType =
  | "SEMANTIC"
  | "LEXICAL"
  | "HYBRID"
  | "EXACT_TITLE";

export interface DuplicateMatch {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  similarity: number;
  matchType: DuplicateMatchType;
}

export interface DuplicateCheckMetadata {
  evaluatedCount: number;
  source: "HYBRID" | "LEXICAL_ONLY";
  hasEmbedding: boolean;
  executionTimeMs: number;
}

export interface DuplicateCheckResponse {
  success: boolean;
  data: {
    matches: DuplicateMatch[];
    metadata: DuplicateCheckMetadata;
  };
}

