import { CookieOptions, Response } from "express";
import { env } from "../config/env";
import { parseDurationToMs } from "./duration";

export const AUTH_COOKIE_NAME = "thiranex_auth";

export const getAuthCookieOptions = (customDuration?: string): CookieOptions => {
  const isProd =
    env.NODE_ENV === "production" || process.env.NODE_ENV === "production";
  const durationStr =
    customDuration || process.env.JWT_EXPIRES_IN || env.JWT_EXPIRES_IN;
  const maxAge = parseDurationToMs(durationStr);

  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/",
    maxAge,
  };
};

export const setAuthCookie = (
  res: Response,
  token: string,
  customDuration?: string
): void => {
  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions(customDuration));
};

export const clearAuthCookie = (res: Response): void => {
  res.clearCookie(AUTH_COOKIE_NAME, {
    ...getAuthCookieOptions(),
    maxAge: 0,
  });
};
