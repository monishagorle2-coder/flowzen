import { SafeTask, TaskStatus } from "@/types/task";

export interface OptimisticStatusResult {
  nextTasks: SafeTask[];
  previousStatus: TaskStatus | null;
}

export function applyOptimisticTaskStatus(
  tasks: SafeTask[],
  taskId: string,
  newStatus: TaskStatus
): OptimisticStatusResult {
  const existing = tasks.find((t) => t.id === taskId);
  if (!existing) {
    return { nextTasks: tasks, previousStatus: null };
  }

  return {
    previousStatus: existing.status,
    nextTasks: tasks.map((t) =>
      t.id === taskId ? { ...t, status: newStatus } : t
    ),
  };
}

export function rollbackTaskStatus(
  tasks: SafeTask[],
  taskId: string,
  previousStatus: TaskStatus
): SafeTask[] {
  return tasks.map((t) =>
    t.id === taskId ? { ...t, status: previousStatus } : t
  );
}

export function reconcileServerTask(
  tasks: SafeTask[],
  serverTask: SafeTask,
  options?: { upsertIfMissing?: boolean }
): SafeTask[] {
  const index = tasks.findIndex((t) => t.id === serverTask.id);
  if (index === -1) {
    return options?.upsertIfMissing ? [serverTask, ...tasks] : tasks;
  }

  const existing = tasks[index];
  const existingTime = Date.parse(existing.updatedAt);
  const incomingTime = Date.parse(serverTask.updatedAt);

  if (
    !Number.isNaN(existingTime) &&
    !Number.isNaN(incomingTime) &&
    incomingTime < existingTime
  ) {
    return tasks;
  }

  return tasks.map((t) => (t.id === serverTask.id ? serverTask : t));
}
