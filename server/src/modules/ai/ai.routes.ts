import { Router } from "express";
import { smartCapture, decompose } from "./ai.controller";
import { aiSmartCaptureSchema, aiDecomposeSchema } from "./ai.schema";
import { validateBody } from "../../middleware/validate.middleware";

const router = Router({ mergeParams: true });

router.post("/smart-capture", validateBody(aiSmartCaptureSchema), smartCapture);
router.post("/decompose", validateBody(aiDecomposeSchema), decompose);

export default router;
