import { Router } from "express";
import {
  createWorkspace,
  listWorkspaces,
  getWorkspace,
} from "./workspace.controller";
import {
  createWorkspaceSchema,
  workspaceParamsSchema,
} from "./workspace.schema";
import {
  validateBody,
  validateParams,
} from "../../middleware/validate.middleware";
import { requireAuth } from "../../middleware/auth.middleware";
import { requireWorkspaceMember } from "../../middleware/workspace.middleware";
import { aiRateLimiter } from "../../middleware/rateLimiter";
import taskRouter from "../task/task.routes";
import aiRouter from "../ai/ai.routes";
import telemetryRouter from "../telemetry/telemetry.routes";

const router = Router();

// All workspace endpoints require an authenticated user session
router.use(requireAuth);

router.post("/", validateBody(createWorkspaceSchema), createWorkspace);

router.get("/", listWorkspaces);

router.get(
  "/:workspaceId",
  validateParams(workspaceParamsSchema),
  requireWorkspaceMember,
  getWorkspace
);

// Nested task routes scoped by workspace: /api/workspaces/:workspaceId/tasks
router.use(
  "/:workspaceId/tasks",
  validateParams(workspaceParamsSchema),
  requireWorkspaceMember,
  taskRouter
);

// Nested AI preview routes scoped by workspace: /api/workspaces/:workspaceId/ai
router.use(
  "/:workspaceId/ai",
  validateParams(workspaceParamsSchema),
  requireWorkspaceMember,
  aiRateLimiter,
  aiRouter
);

// Nested LLMOps telemetry routes scoped by workspace: /api/workspaces/:workspaceId/telemetry
router.use(
  "/:workspaceId/telemetry",
  validateParams(workspaceParamsSchema),
  requireWorkspaceMember,
  telemetryRouter
);

export default router;
