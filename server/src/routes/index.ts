import { Router } from "express";
import healthRouter from "./health.routes";
import authRouter from "../modules/auth/auth.routes";
import workspaceRouter from "../modules/workspace/workspace.routes";

const router = Router();

router.use(healthRouter);
router.use("/auth", authRouter);
router.use("/workspaces", workspaceRouter);

export default router;
