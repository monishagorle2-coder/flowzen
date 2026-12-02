import { Prisma, TaskPriority, TaskStatus, WorkspaceRole } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError } from "../../utils/AppError";
import {
  CreateTaskInput,
  TaskActivityQueryInput,
  TaskListQueryInput,
  UpdateTaskInput,
} from "./task.schema";
import {
  SafeTask,
  SubtaskItem,
  TaskActivityPaginationResult,
  TaskPaginationResult,
  UpdateTaskResult,
} from "./task.types";

const safeTaskSelect = {
  id: true,
  title: true,
  description: true,
  status: true,
  priority: true,
  dueDate: true,
  subtasks: true,
  workspaceId: true,
  ownerId: true,
  createdAt: true,
  updatedAt: true,
} as const;

export class TaskService {
  /**
   * Creates a new task and its corresponding audit trail record in one atomic transaction.
   */
  static async createTask(
    workspaceId: string,
    userId: string,
    input: CreateTaskInput
  ): Promise<SafeTask> {
    return prisma.$transaction(
      async (tx) => {
        const task = await tx.task.create({
          data: {
            title: input.title,
            description: input.description || null,
            priority: input.priority || TaskPriority.MEDIUM,
            dueDate: input.dueDate || null,
            subtasks: (input.subtasks as unknown as Prisma.InputJsonValue) || [],
            status: TaskStatus.TODO,
            workspaceId,
            ownerId: userId,
          },
          select: safeTaskSelect,
        });

        await tx.taskActivity.create({
          data: {
            taskId: task.id,
            taskIdSnapshot: task.id,
            taskTitleSnapshot: task.title,
            userId,
            workspaceId,
            action: "CREATED",
            fromStatus: null,
            toStatus: TaskStatus.TODO,
            metadata: {
              workspaceId,
              priority: task.priority,
              hasDueDate: !!task.dueDate,
              subtasksCount: Array.isArray(task.subtasks)
                ? (task.subtasks as unknown[]).length
                : 0,
            },
          },
        });

        return {
          ...task,
          subtasks: (task.subtasks as unknown as SubtaskItem[]) || [],
        };
      },
      { maxWait: 10000, timeout: 20000 }
    );
  }

  /**
   * Lists tasks belonging exclusively to the specified workspace with pagination and filters.
   */
  static async listTasks(
    workspaceId: string,
    query: TaskListQueryInput
  ): Promise<TaskPaginationResult> {
    const where: Prisma.TaskWhereInput = {
      workspaceId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const take = query.limit;

    const [total, rawTasks] = await Promise.all([
      prisma.task.count({ where }),
      prisma.task.findMany({
        where,
        select: safeTaskSelect,
        skip,
        take,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
    ]);

    const tasks: SafeTask[] = rawTasks.map((t) => ({
      ...t,
      subtasks: (t.subtasks as unknown as SubtaskItem[]) || [],
    }));

    return {
      tasks,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit) || 1,
      },
    };
  }

  /**
   * Retrieves a task scoped strictly by both workspaceId and taskId.
   */
  static async getTaskById(
    workspaceId: string,
    taskId: string
  ): Promise<SafeTask> {
    const task = await prisma.task.findFirst({
      where: {
        id: taskId,
        workspaceId,
      },
      select: safeTaskSelect,
    });

    if (!task) {
      throw new AppError("Task not found", 404);
    }

    return {
      ...task,
      subtasks: (task.subtasks as unknown as SubtaskItem[]) || [],
    };
  }

  /**
   * Updates a task and records the audit activity atomically.
   * Employs optimistic concurrency verification to avoid race conditions.
   * Enforces role-based task ownership permissions: MEMBER can only edit own tasks,
   * ADMIN and OWNER can edit any task in the workspace.
   */
  static async updateTask(
    workspaceId: string,
    taskId: string,
    userId: string,
    userRole: WorkspaceRole,
    input: UpdateTaskInput
  ): Promise<UpdateTaskResult> {
    return prisma.$transaction(
      async (tx) => {
        const existingTask = await tx.task.findFirst({
          where: {
            id: taskId,
            workspaceId,
          },
        });

        if (!existingTask) {
          throw new AppError("Task not found", 404);
        }

        if (userRole === WorkspaceRole.MEMBER && existingTask.ownerId !== userId) {
          throw new AppError(
            "You do not have permission to modify this task.",
            403
          );
        }

        const updateData: Prisma.TaskUpdateInput = {};
        if (input.title !== undefined) updateData.title = input.title;
        if (input.description !== undefined)
          updateData.description = input.description;
        if (input.status !== undefined) updateData.status = input.status;
        if (input.priority !== undefined) updateData.priority = input.priority;
        if (input.dueDate !== undefined) updateData.dueDate = input.dueDate;
        if (input.subtasks !== undefined)
          updateData.subtasks =
            (input.subtasks as unknown as Prisma.InputJsonValue) ?? [];

        const updateResult = await tx.task.updateMany({
          where: {
            id: taskId,
            workspaceId,
            updatedAt: existingTask.updatedAt,
          },
          data: updateData,
        });

        if (updateResult.count === 0) {
          throw new AppError(
            "Task was modified concurrently. Please refresh and try again.",
            409
          );
        }

        const updatedTask = await tx.task.findUniqueOrThrow({
          where: { id: taskId },
          select: safeTaskSelect,
        });

        const statusChanged =
          input.status !== undefined && input.status !== existingTask.status;
        const action = statusChanged ? "STATUS_CHANGED" : "UPDATED";

        await tx.taskActivity.create({
          data: {
            taskId: updatedTask.id,
            taskIdSnapshot: updatedTask.id,
            taskTitleSnapshot: updatedTask.title,
            userId,
            workspaceId,
            action,
            fromStatus: existingTask.status,
            toStatus: updatedTask.status,
            metadata: {
              workspaceId,
              updatedFields: Object.keys(input),
            },
          },
        });

        return {
          task: {
            ...updatedTask,
            subtasks: (updatedTask.subtasks as unknown as SubtaskItem[]) || [],
          },
          action,
          fromStatus: existingTask.status,
          toStatus: updatedTask.status,
        };
      },
      { maxWait: 10000, timeout: 20000 }
    );
  }

  /**
   * Deletes a task and logs the terminal DELETED audit trail entry atomically.
   * Enforces role-based task ownership permissions: MEMBER can only delete own tasks,
   * ADMIN and OWNER can delete any task in the workspace.
   */
  static async deleteTask(
    workspaceId: string,
    taskId: string,
    userId: string,
    userRole: WorkspaceRole
  ): Promise<void> {
    await prisma.$transaction(
      async (tx) => {
        const existingTask = await tx.task.findFirst({
          where: {
            id: taskId,
            workspaceId,
          },
        });

        if (!existingTask) {
          throw new AppError("Task not found", 404);
        }

        if (userRole === WorkspaceRole.MEMBER && existingTask.ownerId !== userId) {
          throw new AppError(
            "You do not have permission to delete this task.",
            403
          );
        }

        await tx.task.delete({
          where: { id: taskId },
        });

        await tx.taskActivity.create({
          data: {
            taskId: null,
            taskIdSnapshot: existingTask.id,
            taskTitleSnapshot: existingTask.title,
            userId,
            workspaceId,
            action: "DELETED",
            fromStatus: existingTask.status,
            toStatus: null,
            metadata: {
              workspaceId,
              deletedAt: new Date().toISOString(),
            },
          },
        });
      },
      { maxWait: 10000, timeout: 20000 }
    );
  }

  /**
   * Retrieves historical audit trail entries for a task within a workspace.
   * Retains full visibility for both active and deleted tasks via immutable snapshots
   * and the native workspaceId column.
   */
  static async listTaskActivities(
    workspaceId: string,
    taskId: string,
    query: TaskActivityQueryInput
  ): Promise<TaskActivityPaginationResult> {
    // Check if task exists in this workspace, or if deleted records exist for this workspace
    const [activeTask, existingActivity] = await Promise.all([
      prisma.task.findFirst({
        where: { id: taskId, workspaceId },
        select: { id: true },
      }),
      prisma.taskActivity.findFirst({
        where: {
          taskIdSnapshot: taskId,
          workspaceId,
        },
        select: { id: true },
      }),
    ]);

    if (!activeTask && !existingActivity) {
      throw new AppError("Task not found", 404);
    }

    const where: Prisma.TaskActivityWhereInput = {
      taskIdSnapshot: taskId,
      workspaceId,
    };

    const skip = (query.page - 1) * query.limit;
    const take = query.limit;

    const [total, rawActivities] = await Promise.all([
      prisma.taskActivity.count({ where }),
      prisma.taskActivity.findMany({
        where,
        select: {
          id: true,
          taskId: true,
          taskIdSnapshot: true,
          taskTitleSnapshot: true,
          userId: true,
          workspaceId: true,
          action: true,
          fromStatus: true,
          toStatus: true,
          metadata: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        skip,
        take,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
    ]);

    const activities = rawActivities.map((a) => ({
      ...a,
      metadata: (a.metadata as Record<string, unknown>) || null,
    }));

    return {
      activities,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit) || 1,
      },
    };
  }
}
