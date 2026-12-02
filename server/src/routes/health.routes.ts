import { Router, Request, Response, NextFunction } from "express";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";

const router = Router();

router.get("/health", (_req: Request, res: Response): void => {
  res.status(200).json({
    status: "ok",
    service: "Flowzen backend",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// Non-production test routes to verify error handling behavior
if (env.NODE_ENV !== "production") {
  // Test simulated unexpected internal server error (500)
  router.get(
    "/error-test",
    (_req: Request, _res: Response, next: NextFunction): void => {
      const error = new Error(
        "Simulated database crash with internal path: C:/app/data/internal.db"
      );
      next(error);
    }
  );

  // Test simulated operational error (e.g. 400 Bad Request)
  router.get(
    "/operational-error-test",
    (_req: Request, _res: Response, next: NextFunction): void => {
      next(new AppError("Invalid input parameter provided", 400));
    }
  );
}

export default router;
