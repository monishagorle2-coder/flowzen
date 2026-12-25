import { afterEach, vi } from "vitest";
import {
  disableExternalAIServices,
  initializeUnitTestEnv,
  isDotenvLocked,
} from "./env-guard";

// Persistent dotenv mock across vi.resetModules() so importing env.ts or calling
// dotenv.config({ override: true }) cannot restore .env / production credentials.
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

// Initialize isolated unit environment immediately before any module imports env/config
initializeUnitTestEnv();

afterEach(() => {
  vi.restoreAllMocks();
  disableExternalAIServices();
});
