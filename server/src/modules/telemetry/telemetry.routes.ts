import { Router } from "express";
import { listWorkspaceTraces } from "./telemetry.controller";

const router = Router({ mergeParams: true });

router.get("/traces", listWorkspaceTraces);

export default router;
