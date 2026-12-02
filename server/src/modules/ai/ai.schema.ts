import { z } from "zod";
import { isValidIanaTimezone } from "./deterministic-parser";

/**
 * Schema for Smart Capture endpoint
 * Validates prompt length, optional IANA timezone identifier, and reference date.
 * Rejects invalid supplied timezones with a clear 400 error.
 */
export const aiSmartCaptureSchema = z
  .object({
    rawPrompt: z
      .string({ required_error: "Prompt cannot be empty" })
      .trim()
      .min(1, "Prompt cannot be empty")
      .max(2000, "Prompt cannot exceed 2000 characters"),
    userTimezone: z
      .string()
      .trim()
      .max(64, "Timezone identifier too long")
      .optional()
      .refine((val) => val === undefined || isValidIanaTimezone(val), {
        message: "Invalid IANA timezone identifier",
      }),
    referenceDate: z
      .string()
      .datetime({ offset: true })
      .optional()
      .or(
        z
          .string()
          .regex(
            /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/,
            "Invalid reference date format"
          )
          .optional()
      ),
  })
  .strict({
    message: "Unexpected fields provided in Smart Capture request.",
  });

export type AISmartCaptureInput = z.infer<typeof aiSmartCaptureSchema>;

/**
 * Schema for Task Decomposition endpoint
 * Validates task title, optional description, optional IANA timezone, and reference date.
 */
export const aiDecomposeSchema = z
  .object({
    title: z
      .string({ required_error: "Task title is required" })
      .trim()
      .min(1, "Task title is required")
      .max(200, "Task title cannot exceed 200 characters"),
    description: z
      .string()
      .trim()
      .max(2000, "Task description cannot exceed 2000 characters")
      .optional()
      .nullable(),
    userTimezone: z
      .string()
      .trim()
      .max(64, "Timezone identifier too long")
      .optional()
      .refine((val) => val === undefined || isValidIanaTimezone(val), {
        message: "Invalid IANA timezone identifier",
      }),
    referenceDate: z
      .string()
      .datetime({ offset: true })
      .optional()
      .or(
        z
          .string()
          .regex(
            /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/,
            "Invalid reference date format"
          )
          .optional()
      ),
  })
  .strict({
    message: "Unexpected fields provided in Decompose request.",
  });

export type AIDecomposeInput = z.infer<typeof aiDecomposeSchema>;
