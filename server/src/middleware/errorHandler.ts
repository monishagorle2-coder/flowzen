import { Request, Response, NextFunction } from "express";
import { AppError } from "../utils/AppError";

export const errorHandler = (
  err: Error | AppError,
  req: Request,
  res: Response,
  _next: NextFunction
): void => {
  const isAppError =
    err instanceof AppError ||
    ("isOperational" in err && (err as AppError).isOperational === true);

  const statusCode =
    "statusCode" in err &&
    typeof err.statusCode === "number" &&
    err.statusCode >= 400 &&
    err.statusCode < 600
      ? err.statusCode
      : 500;

  // Log detailed error diagnostics on the server for observability and auditing
  console.error(
    `[Error] ${req.method} ${req.originalUrl} - Status: ${statusCode}`,
    {
      name: err.name,
      message: err.message,
      stack: err.stack,
    }
  );

  // Safe client-facing message:
  // Operational errors (< 500) preserve their safe, intentional client message.
  // Any 500 or unknown internal error returns a sanitized generic message to prevent information disclosure.
  const clientMessage =
    isAppError && statusCode < 500 ? err.message : "Internal server error";

  res.status(statusCode).json({
    success: false,
    error: {
      message: clientMessage,
      statusCode,
    },
  });
};
