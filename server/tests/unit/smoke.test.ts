import { describe, expect, it } from "vitest";
import { env } from "@/config/env";
import { CircuitBreaker } from "@/modules/ai/circuit-breaker";
import { DeterministicParser } from "@/modules/ai/deterministic-parser";
import { parseDurationToMs } from "@/utils/duration";

describe("Backend Unit Testing Infrastructure Smoke Test", () => {
  it("resolves TypeScript source modules via @/ path alias without compilation to dist/", () => {
    expect(env.NODE_ENV).toBe("test");
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.LANGFUSE_PUBLIC_KEY).toBeUndefined();
    expect(env.LANGFUSE_SECRET_KEY).toBeUndefined();
    expect(parseDurationToMs("15m")).toBe(15 * 60 * 1000);
  });

  it("runs CircuitBreaker and offline DeterministicParser without database or AI network calls", () => {
    const breaker = new CircuitBreaker(2, 5000);
    const gen1 = breaker.canExecute().generation;
    breaker.recordFailure(gen1);
    expect(breaker.getState()).toBe("CLOSED");

    const gen2 = breaker.canExecute().generation;
    breaker.recordFailure(gen2);
    expect(breaker.getState()).toBe("OPEN");

    const parser = new DeterministicParser();
    const parsed = parser.parse({
      rawPrompt: "Urgent: prepare database migration review",
      userTimezone: "UTC",
      referenceDate: "2026-12-25T10:00:00.000Z",
    });

    expect(parsed.priority).toBe("HIGH");
    expect(parsed.title.length).toBeGreaterThan(0);
    expect(parsed.status).toBe("TODO");
  });
});
