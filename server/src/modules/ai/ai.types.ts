import { z } from "zod";
import { TaskPriority, TaskStatus } from "@prisma/client";

/**
 * Strict Subtask Schema
 * Title: 1 - 160 characters
 * Completed: strictly false for new suggestions
 */
export const AISubtaskSchema = z
  .object({
    id: z.string().min(1),
    title: z
      .string()
      .trim()
      .min(1, "Subtask title must be at least 1 character")
      .max(160, "Subtask title cannot exceed 160 characters"),
    completed: z.literal(false),
  })
  .strict();

export type AISubtask = z.infer<typeof AISubtaskSchema>;

/**
 * Strict AI Task Suggestion Schema
 * Title: 1 - 200 characters
 * Description: maximum 2000 characters or null
 * Priority: LOW | MEDIUM | HIGH (matching Prisma TaskPriority)
 * Status: strictly TODO
 * DueDate: valid ISO string or null
 * Subtasks: maximum 8 items
 */
export const AITaskSuggestionSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Task title must be at least 1 character")
      .max(200, "Task title cannot exceed 200 characters"),
    description: z
      .string()
      .trim()
      .max(2000, "Task description cannot exceed 2000 characters")
      .nullable()
      .transform((val) => (val && val.length > 0 ? val : null)),
    priority: z.nativeEnum(TaskPriority).default(TaskPriority.MEDIUM),
    status: z.literal(TaskStatus.TODO).default(TaskStatus.TODO),
    dueDate: z
      .string()
      .datetime({ offset: true })
      .nullable()
      .or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/).nullable()),
    subtasks: z
      .array(AISubtaskSchema)
      .max(8, "Cannot exceed 8 subtasks")
      .default([]),
  })
  .strict();

export type AITaskSuggestion = z.infer<typeof AITaskSuggestionSchema>;

/**
 * Raw JSON Output Schema expected from Gemini
 * (Gemini returns dueDate as YYYY-MM-DD or null, which is subsequently converted by Flowzen resolver)
 */
export const RawGeminiOutputSchema = z
  .object({
    title: z.string().min(1).max(200),
    description: z.string().max(2000).nullable().optional(),
    priority: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM"),
    status: z.literal("TODO").default("TODO"),
    dueDate: z.string().nullable().optional(),
    subtasks: z
      .array(
        z
          .object({
            id: z.string().optional(),
            title: z.string().min(1).max(160),
            completed: z.boolean().optional(),
          })
          .strict()
      )
      .max(8)
      .default([]),
  })
  .strict();

export type RawGeminiOutput = z.infer<typeof RawGeminiOutputSchema>;

/**
 * OpenAPI 3.0 / Gemini Schema Definition for structured output
 */
export const GEMINI_TASK_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: {
      type: "STRING",
      description: "Concise, actionable task title between 1 and 200 characters.",
    },
    description: {
      type: "STRING",
      nullable: true,
      description: "Detailed description of the task, up to 2000 characters. Return null if not provided.",
    },
    priority: {
      type: "STRING",
      enum: ["LOW", "MEDIUM", "HIGH"],
      description: "Priority of the task: LOW, MEDIUM, or HIGH.",
    },
    status: {
      type: "STRING",
      enum: ["TODO"],
      description: "Always TODO for newly generated tasks.",
    },
    dueDate: {
      type: "STRING",
      nullable: true,
      description: "Extracted calendar date in YYYY-MM-DD format, or null if no due date is stated.",
    },
    subtasks: {
      type: "ARRAY",
      description: "List of up to 8 actionable subtasks.",
      items: {
        type: "OBJECT",
        properties: {
          id: {
            type: "STRING",
            description: "Unique subtask identifier, e.g., 'subtask-1'.",
          },
          title: {
            type: "STRING",
            description: "Subtask title between 1 and 160 characters.",
          },
          completed: {
            type: "BOOLEAN",
            description: "Always false for newly proposed subtasks.",
          },
        },
        required: ["id", "title", "completed"],
      },
    },
  },
  required: ["title", "description", "priority", "status", "dueDate", "subtasks"],
};

/**
 * Input request payload for AI task parsing
 */
export interface AITaskParseInput {
  rawPrompt: string;
  userTimezone?: string;
  referenceDate?: string; // Optional reference ISO string (default: current Date)
}

/**
 * Input payload for AI task decomposition
 */
export interface AIDecomposeInput {
  title: string;
  description?: string | null;
  userTimezone?: string;
  referenceDate?: string;
}

/**
 * Service Result wrapper for Smart Capture
 */
export interface AIGenerationResult {
  suggestion: AITaskSuggestion;
  source: "gemini" | "deterministic";
  modelUsed?: string;
  latencyMs: number;
}

/**
 * Service Result wrapper for Decomposition
 */
export interface AIDecompositionResult {
  subtasks: AISubtask[];
  mode: "explicit" | "heuristic";
  source: "gemini" | "deterministic";
  modelUsed?: string;
  latencyMs: number;
}

/**
 * Result wrapper for Task Embedding generation
 */
export interface AIEmbeddingSuccess {
  status: "SUCCESS";
  embedding: number[];
  dimensions: 768;
  model: string;
  latencyMs: number;
}

export interface AIEmbeddingUnavailable {
  status: "UNAVAILABLE";
  reason: string;
  latencyMs: number;
}

export type AIEmbeddingResult = AIEmbeddingSuccess | AIEmbeddingUnavailable;
