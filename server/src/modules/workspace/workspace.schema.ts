import { z } from "zod";

export const createWorkspaceSchema = z
  .object({
    name: z
      .string({ required_error: "Workspace name is required" })
      .trim()
      .min(1, "Workspace name cannot be empty")
      .max(100, "Workspace name cannot exceed 100 characters"),
    description: z
      .string()
      .trim()
      .max(500, "Description cannot exceed 500 characters")
      .optional()
      .nullable(),
  })
  .strict({
    message: "Unexpected fields provided. Only name and description are allowed.",
  });

export const workspaceParamsSchema = z.object({
  workspaceId: z
    .string({ required_error: "Workspace ID is required" })
    .trim()
    .min(1, "Workspace ID cannot be empty"),
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type WorkspaceParamsInput = z.infer<typeof workspaceParamsSchema>;
