import { TaskPriority, TaskStatus } from "@prisma/client";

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
  dueDate: Date | null;
  subtasks: SubtaskItem[];
  workspaceId: string;
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface SafeTaskActivity {
  id: string;
  taskId: string | null;
  taskIdSnapshot: string;
  taskTitleSnapshot: string;
  userId: string | null;
  workspaceId: string | null;
  action: string;
  fromStatus: TaskStatus | null;
  toStatus: TaskStatus | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
  user?: {
    id: string;
    name: string | null;
    email: string;
  } | null;
}

export interface TaskPaginationResult {
  tasks: SafeTask[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface UpdateTaskResult {
  task: SafeTask;
  action: "STATUS_CHANGED" | "UPDATED";
  fromStatus: TaskStatus;
  toStatus: TaskStatus;
}

export interface TaskActivityPaginationResult {
  activities: SafeTaskActivity[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
