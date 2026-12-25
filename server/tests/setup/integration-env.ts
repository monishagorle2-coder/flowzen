import { afterEach, vi } from "vitest";
import {
  disableExternalAIServices,
  initializeIntegrationTestEnv,
  isDotenvLocked,
} from "./env-guard";

// Persistent dotenv mock across vi.resetModules() so no test or module reload
// can restore production/dev credentials from .env files.
vi.mock("dotenv", async (importOriginal) => {
  const actual = await importOriginal<typeof import("dotenv")>();
  const actualWithDefault = actual as typeof actual & {
    default?: typeof actual;
  };
  const guardedConfig: typeof actual.config = (...args) => {
    if (isDotenvLocked()) {
      return { parsed: {} };
    }
    return actual.config(...args);
  };
  return {
    ...actual,
    config: guardedConfig,
    default: {
      ...(actualWithDefault.default ?? actual),
      config: guardedConfig,
    },
  };
});

// Fail closed BEFORE importing Prisma, Express, or server config
initializeIntegrationTestEnv();

afterEach(async () => {
  vi.restoreAllMocks();
  disableExternalAIServices();

  try {
    const { TelemetryService } = await import(
      "../../src/modules/telemetry/telemetry.service"
    );
    await TelemetryService.flushPending();
  } catch {
    // Ignore when telemetry service was not loaded by the active test file
  }
});
