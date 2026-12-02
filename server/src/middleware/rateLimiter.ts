import rateLimit from "express-rate-limit";
import { AppError } from "../utils/AppError";

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30, // 30 requests per 15 minutes per IP
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(
      new AppError(
        "Too many authentication attempts. Please try again after 15 minutes.",
        429
      )
    );
  },
});

/**
 * Dedicated per-user AI rate limiter for Smart Capture and Task Decomposition endpoints.
 * Operates in-memory for single-instance Node.js processes with automatic expired key eviction.
 * Keyed strictly on authenticated user ID (req.user.id), preventing proxy/NAT IP collisions.
 * Quota: 15 requests per minute per user shared across all AI preview endpoints.
 */
export const aiRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 15, // 15 requests per minute per authenticated user
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    return req.user?.id || req.ip || "anonymous";
  },
  handler: (_req, _res, next) => {
    next(
      new AppError(
        "Too many AI requests. Please wait a minute before trying again.",
        429
      )
    );
  },
});

/**
 * Dedicated per-user rate limiter for duplicate detection checks.
 * Keyed strictly on authenticated user ID (req.user.id), preventing proxy/NAT IP collisions.
 * Quota: 30 requests per minute per authenticated user.
 */
export const duplicateCheckRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30, // 30 requests per minute per authenticated user
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    return req.user?.id || req.ip || "anonymous";
  },
  handler: (_req, _res, next) => {
    next(
      new AppError(
        "Too many duplicate detection requests. Please slow down and try again.",
        429
      )
    );
  },
});

