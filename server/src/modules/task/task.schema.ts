import { z } from "zod";
import { TaskPriority, TaskStatus } from "@prisma/client";

export const subtaskItemSchema = z
  .object({
    id: z.string().trim().min(1).max(50),
    title: z
      .string({ required_error: "Subtask title is required" })
      .trim()
      .min(1, "Subtask title cannot be empty")
      .max(200, "Subtask title cannot exceed 200 characters"),
    completed: z.boolean().default(false),
  })
  .strict();

export const createTaskSchema = z
  .object({
    title: z
      .string({ required_error: "Task title is required" })
      .trim()
      .min(1, "Task title cannot be empty")
      .max(200, "Task title cannot exceed 200 characters"),
    description: z
      .string()
      .trim()
      .max(5000, "Description cannot exceed 5000 characters")
      .optional()
      .nullable(),
    priority: z
      .nativeEnum(TaskPriority, {
        errorMap: () => ({
          message: "Priority must be LOW, MEDIUM, or HIGH",
        }),
      })
      .optional()
      .default(TaskPriority.MEDIUM),
    dueDate: z
      .string()
      .refine((val) => !isNaN(Date.parse(val)), {
        message: "Invalid dueDate format. Please provide a valid date string.",
      })
      .transform((val) => new Date(val))
      .optional()
      .nullable(),
    subtasks: z
      .array(subtaskItemSchema)
      .max(50, "Subtasks cannot exceed 50 items")
      .optional()
      .default([]),
  })
  .strict({
    message:
      "Unexpected fields provided. Only title, description, priority, dueDate, and subtasks are allowed.",
  });

export const updateTaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Task title cannot be empty")
      .max(200, "Task title cannot exceed 200 characters")
      .optional(),
    description: z
      .string()
      .trim()
      .max(5000, "Description cannot exceed 5000 characters")
      .optional()
      .nullable(),
    status: z
      .nativeEnum(TaskStatus, {
        errorMap: () => ({
          message: "Status must be TODO, IN_PROGRESS, or DONE",
        }),
      })
      .optional(),
    priority: z
      .nativeEnum(TaskPriority, {
        errorMap: () => ({
          message: "Priority must be LOW, MEDIUM, or HIGH",
        }),
      })
      .optional(),
    dueDate: z
      .string()
      .refine((val) => !isNaN(Date.parse(val)), {
        message: "Invalid dueDate format. Please provide a valid date string.",
      })
      .transform((val) => new Date(val))
      .optional()
      .nullable(),
    subtasks: z
      .array(subtaskItemSchema)
      .max(50, "Subtasks cannot exceed 50 items")
      .optional()
      .nullable(),
  })
  .strict({
    message: "Unexpected fields provided for update.",
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one editable field must be provided for update.",
  });

export const taskParamsSchema = z.object({
  workspaceId: z
    .string({ required_error: "Workspace ID is required" })
    .trim()
    .min(1, "Workspace ID cannot be empty"),
  taskId: z
    .string({ required_error: "Task ID is required" })
    .trim()
    .min(1, "Task ID cannot be empty"),
});

export const taskListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z
    .nativeEnum(TaskStatus, {
      errorMap: () => ({
        message: "Status filter must be TODO, IN_PROGRESS, or DONE",
      }),
    })
    .optional(),
  priority: z
    .nativeEnum(TaskPriority, {
      errorMap: () => ({
        message: "Priority filter must be LOW, MEDIUM, or HIGH",
      }),
    })
    .optional(),
});

export const taskActivityQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type TaskParamsInput = z.infer<typeof taskParamsSchema>;
export type TaskListQueryInput = z.infer<typeof taskListQuerySchema>;
export type TaskActivityQueryInput = z.infer<typeof taskActivityQuerySchema>;

export const duplicateCheckSchema = z
  .object({
    title: z
      .string({ required_error: "Title is required for duplicate check" })
      .trim()
      .min(1, "Title cannot be empty")
      .max(200, "Title cannot exceed 200 characters"),
    description: z
      .string()
      .trim()
      .max(5000, "Description cannot exceed 5000 characters")
      .optional()
      .nullable(),
    excludeTaskId: z.string().trim().min(1).max(50).optional().nullable(),
    threshold: z.number().min(0.1).max(1.0).optional().default(0.8),
    limit: z.number().int().min(1).max(10).optional().default(5),
  })
  .strict();

export const duplicateMatchSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  priority: z.string(),
  similarity: z.number(),
  matchType: z.enum(["SEMANTIC", "LEXICAL", "HYBRID", "EXACT_TITLE"]),
});

export const duplicateCheckMetadataSchema = z.object({
  evaluatedCount: z.number(),
  source: z.enum(["HYBRID", "LEXICAL_ONLY"]),
  hasEmbedding: z.boolean(),
  executionTimeMs: z.number(),
});

export const duplicateCheckResponseDataSchema = z.object({
  matches: z.array(duplicateMatchSchema),
  metadata: duplicateCheckMetadataSchema,
});

export type DuplicateCheckInput = z.infer<typeof duplicateCheckSchema>;
export type DuplicateMatch = z.infer<typeof duplicateMatchSchema>;
export type DuplicateCheckMetadata = z.infer<
  typeof duplicateCheckMetadataSchema
>;
export type DuplicateCheckResponseData = z.infer<
  typeof duplicateCheckResponseDataSchema
>;

