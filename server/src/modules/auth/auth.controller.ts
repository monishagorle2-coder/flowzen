import { Request, Response } from "express";
import { AuthService } from "./auth.service";
import { setAuthCookie, clearAuthCookie } from "../../utils/cookie";
import { asyncHandler } from "../../utils/asyncHandler";

export const register = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const { user, token } = await AuthService.register(req.body);
    setAuthCookie(res, token);

    res.status(201).json({
      success: true,
      data: { user },
    });
  }
);

export const login = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const { user, token } = await AuthService.login(req.body);
    setAuthCookie(res, token);

    res.status(200).json({
      success: true,
      data: { user },
    });
  }
);

export const me = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    res.status(200).json({
      success: true,
      data: { user: req.user },
    });
  }
);

export const logout = asyncHandler(
  async (_req: Request, res: Response): Promise<void> => {
    clearAuthCookie(res);

    res.status(200).json({
      success: true,
      message: "Logged out successfully",
    });
  }
);
