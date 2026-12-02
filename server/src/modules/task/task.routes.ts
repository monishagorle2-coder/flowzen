import { Router } from "express";
import {
  checkTaskDuplicates,
  createTask,
  deleteTask,
  getTask,
  listTaskActivities,
  listTasks,
  updateTask,
} from "./task.controller";
import {
  createTaskSchema,
  duplicateCheckSchema,
  taskActivityQuerySchema,
  taskListQuerySchema,
  taskParamsSchema,
  updateTaskSchema,
} from "./task.schema";
import {
  validateBody,
  validateParams,
  validateQuery,
} from "../../middleware/validate.middleware";
import { duplicateCheckRateLimiter } from "../../middleware/rateLimiter";

const router = Router({ mergeParams: true });

router.post("/", validateBody(createTaskSchema), createTask);

router.post(
  "/duplicate-check",
  duplicateCheckRateLimiter,
  validateBody(duplicateCheckSchema),
  checkTaskDuplicates
);

router.get("/", validateQuery(taskListQuerySchema), listTasks);

router.get("/:taskId", validateParams(taskParamsSchema), getTask);

router.patch(
  "/:taskId",
  validateParams(taskParamsSchema),
  validateBody(updateTaskSchema),
  updateTask
);

router.delete("/:taskId", validateParams(taskParamsSchema), deleteTask);

router.get(
  "/:taskId/activities",
  validateParams(taskParamsSchema),
  validateQuery(taskActivityQuerySchema),
  listTaskActivities
);

export default router;
