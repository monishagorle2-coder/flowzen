import type { Application } from "express";
import request, { type Test } from "supertest";
import { AUTH_COOKIE_NAME } from "../../src/utils/cookie";

export interface HttpHelperOptions {
  origin?: string;
}

export function extractAuthCookie(
  setCookieHeaders: string | string[] | undefined,
  cookieName: string = AUTH_COOKIE_NAME
): string | null {
  if (!setCookieHeaders) {
    return null;
  }
  const cookies = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : [setCookieHeaders];

  for (const header of cookies) {
    if (header.startsWith(`${cookieName}=`)) {
      const match = header.match(new RegExp(`^${cookieName}=([^;]+)`));
      return match ? match[1] : null;
    }
  }
  return null;
}

export function formatAuthCookieHeader(
  token: string,
  cookieName: string = AUTH_COOKIE_NAME
): string {
  return `${cookieName}=${token}`;
}

/**
 * Wraps Supertest with Flowzen's CSRF-safe default Origin header for mutating requests.
 * Individual tests may override or omit Origin via explicit `.set(...)` calls.
 */
export function createHttpTestClient(
  app: Application,
  options: HttpHelperOptions = {}
) {
  const defaultOrigin = options.origin || process.env.CLIENT_URL || "http://localhost:3000";

  const attachDefaults = (req: Test, attachOrigin: boolean): Test => {
    if (attachOrigin) {
      req.set("Origin", defaultOrigin);
    }
    return req;
  };

  return {
    get: (url: string) => request(app).get(url),
    post: (url: string) => attachDefaults(request(app).post(url), true),
    patch: (url: string) => attachDefaults(request(app).patch(url), true),
    put: (url: string) => attachDefaults(request(app).put(url), true),
    delete: (url: string) => attachDefaults(request(app).delete(url), true),
    raw: () => request(app),
  };
}
