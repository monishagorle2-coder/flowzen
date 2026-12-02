import { Router } from "express";
import { register, login, me, logout } from "./auth.controller";
import { registerSchema, loginSchema } from "./auth.schema";
import { validateBody } from "../../middleware/validate.middleware";
import { requireAuth } from "../../middleware/auth.middleware";
import { authRateLimiter } from "../../middleware/rateLimiter";

const router = Router();

router.post(
  "/register",
  authRateLimiter,
  validateBody(registerSchema),
  register
);
router.post("/login", authRateLimiter, validateBody(loginSchema), login);
router.get("/me", requireAuth, me);
router.post("/logout", logout);

export default router;
