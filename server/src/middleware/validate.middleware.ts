import { Request, Response, NextFunction, RequestHandler } from "express";
import { ZodSchema } from "zod";
import { AppError } from "../utils/AppError";

export const validateBody = (schema: ZodSchema): RequestHandler => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const errorMessages = result.error.errors
        .map((e) => e.message)
        .join(", ");
      return next(new AppError(errorMessages, 400));
    }
    req.body = result.data;
    next();
  };
};

export const validateParams = (schema: ZodSchema): RequestHandler => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      const errorMessages = result.error.errors
        .map((e) => e.message)
        .join(", ");
      return next(new AppError(errorMessages, 400));
    }
    req.params = result.data;
    next();
  };
};

export const validateQuery = (schema: ZodSchema): RequestHandler => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      const errorMessages = result.error.errors
        .map((e) => e.message)
        .join(", ");
      return next(new AppError(errorMessages, 400));
    }
    req.query = result.data as any;
    next();
  };
};
