import { Request, Response, NextFunction } from "express";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Parses and returns the canonical origin (scheme://host:port) from a URL string,
 * or null if invalid/malformed.
 */
function extractCanonicalOrigin(urlString: string): string | null {
  try {
    const url = new URL(urlString);
    return url.origin.toLowerCase();
  } catch {
    return null;
  }
}

export const verifyOrigin = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  // Safe read-only HTTP methods are exempt from CSRF checks
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  // Reject explicit cross-site browser fetch metadata
  const secFetchSite = req.headers["sec-fetch-site"];
  if (
    typeof secFetchSite === "string" &&
    secFetchSite.toLowerCase() === "cross-site"
  ) {
    return next(
      new AppError(
        "Cross-site request blocked by browser fetch metadata policy",
        403
      )
    );
  }

  const originHeader = req.headers.origin;
  const refererHeader = req.headers.referer;

  // Reject state-changing requests when both Origin and Referer are missing
  if (!originHeader && !refererHeader) {
    return next(
      new AppError(
        "Missing required Origin or Referer header for state-changing request",
        403
      )
    );
  }

  const expectedOrigin = extractCanonicalOrigin(env.CLIENT_URL);
  if (!expectedOrigin) {
    return next(
      new AppError("Server configuration error: invalid CLIENT_URL", 500)
    );
  }

  // If Origin header is present, validate it
  if (originHeader !== undefined) {
    if (typeof originHeader !== "string") {
      return next(new AppError("Malformed Origin header", 403));
    }

    const trimmedOrigin = originHeader.trim();
    if (trimmedOrigin === "null" || trimmedOrigin === "") {
      return next(new AppError("Invalid or null Origin header", 403));
    }

    const parsedOrigin = extractCanonicalOrigin(trimmedOrigin);
    if (!parsedOrigin) {
      return next(new AppError("Malformed Origin header", 403));
    }

    if (parsedOrigin !== expectedOrigin) {
      return next(
        new AppError("Cross-origin request blocked by CSRF protection", 403)
      );
    }
  }

  // If Referer header is present, validate it
  if (refererHeader !== undefined) {
    if (typeof refererHeader !== "string") {
      return next(new AppError("Malformed Referer header", 403));
    }

    const trimmedReferer = refererHeader.trim();
    if (trimmedReferer === "") {
      return next(new AppError("Malformed Referer header", 403));
    }

    const parsedRefererOrigin = extractCanonicalOrigin(trimmedReferer);
    if (!parsedRefererOrigin) {
      return next(new AppError("Malformed Referer header", 403));
    }

    if (parsedRefererOrigin !== expectedOrigin) {
      return next(
        new AppError("Cross-origin request blocked by CSRF protection", 403)
      );
    }
  }

  next();
};
