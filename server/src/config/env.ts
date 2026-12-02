import dotenv from "dotenv";
import { z } from "zod";
import { parseDurationToMs } from "../utils/duration";

dotenv.config();

const emptyToUndefined = (val?: string) => {
  const trimmed = val?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
};

const strictIntegerInRange = (
  name: string,
  min: number,
  max: number,
  defaultVal: number
) =>
  z
    .string()
    .default(String(defaultVal))
    .transform((val, ctx) => {
      const trimmed = val.trim();
      if (!/^\d+$/.test(trimmed)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${name} must be a valid integer string without letters or decimals (received: "${val}")`,
        });
        return z.NEVER;
      }
      const parsed = Number(trimmed);
      if (!Number.isSafeInteger(parsed)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${name} exceeds safe integer bounds`,
        });
        return z.NEVER;
      }
      if (parsed < min || parsed > max) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${name} must be between ${min} and ${max} (received: ${parsed})`,
        });
        return z.NEVER;
      }
      return parsed;
    });

const envSchema = z.object({
  PORT: z.string().default("5000").transform((val) => {
    const parsed = parseInt(val, 10);
    if (isNaN(parsed) || parsed <= 0) {
      throw new Error(`Invalid PORT: ${val}`);
    }
    return parsed;
  }),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  CLIENT_URL: z.string().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DIRECT_URL: z.string().optional(),
  JWT_SECRET: z
    .string()
    .min(32, "JWT_SECRET must be at least 32 characters in all environments"),
  JWT_EXPIRES_IN: z
    .string()
    .default("7d")
    .refine(
      (val) => {
        try {
          parseDurationToMs(val);
          return true;
        } catch {
          return false;
        }
      },
      {
        message:
          'JWT_EXPIRES_IN must be a valid duration string (e.g. "60s", "15m", "24h", "7d")',
      }
    ),
  GEMINI_API_KEY: z.string().optional().transform(emptyToUndefined),
  AI_MODEL_FAST: z.string().optional().transform(emptyToUndefined),
  AI_MODEL_COMPLEX: z.string().optional().transform(emptyToUndefined),
  AI_MODEL_FALLBACK: z.string().optional().transform(emptyToUndefined),
  GEMINI_EMBEDDING_MODEL: z.string().optional().transform(emptyToUndefined),

  AI_TIMEOUT_MS: strictIntegerInRange("AI_TIMEOUT_MS", 1000, 120000, 15000),
  AI_MAX_RETRIES: strictIntegerInRange("AI_MAX_RETRIES", 0, 5, 2),
  AI_CIRCUIT_FAILURE_THRESHOLD: strictIntegerInRange("AI_CIRCUIT_FAILURE_THRESHOLD", 1, 50, 5),
  AI_CIRCUIT_RESET_TIMEOUT_MS: strictIntegerInRange("AI_CIRCUIT_RESET_TIMEOUT_MS", 5000, 600000, 60000),

  // Langfuse LLMOps Telemetry (Optional - disables remote export cleanly when unset)
  LANGFUSE_PUBLIC_KEY: z.string().optional().transform(emptyToUndefined),
  LANGFUSE_SECRET_KEY: z.string().optional().transform(emptyToUndefined),
  LANGFUSE_BASE_URL: z.string().optional().transform(emptyToUndefined),
  LANGFUSE_HOST: z.string().optional().transform(emptyToUndefined),
  LANGFUSE_TRACING_ENVIRONMENT: z.string().optional().transform(emptyToUndefined),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error("Environment configuration error:", parsedEnv.error.format());
  process.exit(1);
}

export const env = parsedEnv.data;
export type Env = typeof env;

