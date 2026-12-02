import { Request, Response, NextFunction } from "express";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Parses and returns the canonical origin (scheme://host:port) from a URL string,
 * or null if invalid/malformed.
 */
export function extractCanonicalOrigin(urlString: string): string | null {
  try {
    const url = new URL(urlString);
    if (url.origin === "null") {
      return null;
    }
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

  let verifiedOriginMatch = false;

  // If Origin header is present, validate it strictly against configured CLIENT_URL origin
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

    verifiedOriginMatch = true;
  }

  // If Referer header is present, validate it strictly against configured CLIENT_URL origin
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

  // Allow Sec-Fetch-Site: cross-site ONLY when Origin header was provided and strictly matched CLIENT_URL
  const rawSecFetchSite = req.headers["sec-fetch-site"];
  const secFetchSiteValues = Array.isArray(rawSecFetchSite)
    ? rawSecFetchSite
    : typeof rawSecFetchSite === "string"
    ? [rawSecFetchSite]
    : [];

  const isCrossSite = secFetchSiteValues.some(
    (v) => v.trim().toLowerCase() === "cross-site"
  );

  if (isCrossSite && !verifiedOriginMatch) {
    return next(
      new AppError(
        "Cross-site request blocked by browser fetch metadata policy",
        403
      )
    );
  }

  next();
};
