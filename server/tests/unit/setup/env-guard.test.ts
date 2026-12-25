import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import dotenv from "dotenv";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertSafeIsolatedTestDatabase,
  DatabaseIsolationError,
  initializeIntegrationTestEnv,
  initializeUnitTestEnv,
  neutralizeDotenvLoading,
  restoreDotenvForGuardTests,
  sanitizeDatabaseUrl,
} from "../../setup/env-guard";
import { getTestPrisma, resetLazyTestPrismaForTesting } from "../../setup/db-helpers";

describe("Database & Test Environment Safety Guard", () => {
  const tempFiles: string[] = [];

  const createTempEnvFile = (contents: string): string => {
    const filePath = path.join(
      os.tmpdir(),
      `flowzen-guard-${Date.now()}-${Math.random().toString(36).slice(2)}.env`
    );
    fs.writeFileSync(filePath, contents, "utf8");
    tempFiles.push(filePath);
    return filePath;
  };

  afterEach(() => {
    while (tempFiles.length > 0) {
      const f = tempFiles.pop();
      if (f && fs.existsSync(f)) {
        fs.unlinkSync(f);
      }
    }
    resetLazyTestPrismaForTesting();
    initializeUnitTestEnv();
  });

  it("requires explicit TEST_DATABASE_URL and never falls back to DATABASE_URL", () => {
    expect(() =>
      assertSafeIsolatedTestDatabase(undefined, {
        label: "TEST_DATABASE_URL",
        existingDatabaseUrl:
          "postgresql://user:pass@localhost:5433/flowzen_isolated_test",
        forbiddenEnvFiles: [],
        isolatedTestInstanceFlag: "true",
      })
    ).toThrowError(DatabaseIsolationError);
  });

  it("requires explicit TEST_DIRECT_URL during integration initialization and never falls back to DIRECT_URL", () => {
    expect(() =>
      initializeIntegrationTestEnv({
        TEST_DATABASE_URL:
          "postgresql://pg:pg@localhost:5434/flowzen_isolated_test",
        TEST_DIRECT_URL: undefined,
        DATABASE_URL: "postgresql://prod:secret@ep-xyz.neon.tech/todo_db",
        DIRECT_URL: "postgresql://pg:pg@localhost:5433/flowzen_isolated_test",
        FLOWZEN_TEST_DB_ISOLATED: "true",
      })
    ).toThrowError(/TEST_DIRECT_URL is required/i);
  });

  it("rejects TEST_DATABASE_URL and TEST_DIRECT_URL pointing to different databases or schemas", () => {
    expect(() =>
      initializeIntegrationTestEnv({
        TEST_DATABASE_URL:
          "postgresql://pg:pg@localhost:5433/flowzen_isolated_test",
        TEST_DIRECT_URL:
          "postgresql://pg:pg@localhost:5433/flowzen_isolated_test_other",
        FLOWZEN_TEST_DB_ISOLATED: "true",
      })
    ).toThrowError(/must target the same isolated database and schema/i);

    expect(() =>
      initializeIntegrationTestEnv({
        TEST_DATABASE_URL:
          "postgresql://pg:pg@localhost:5433/flowzen_isolated_test?schema=vitest_a",
        TEST_DIRECT_URL:
          "postgresql://pg:pg@localhost:5433/flowzen_isolated_test?schema=vitest_b",
        FLOWZEN_TEST_DB_ISOLATED: "true",
      })
    ).toThrowError(/must target the same isolated database and schema/i);
  });

  it("rejects Neon, listed cloud hosts, and arbitrary unlisted remote hosts even with isolation flag", () => {
    const remoteUrls = [
      "postgresql://user:pass@ep-cool-pooler.us-east-2.aws.neon.tech/flowzen_isolated_test?sslmode=require",
      "postgresql://user:pass@dpg-123.oregon-postgres.render.com/flowzen_isolated_test",
      "postgresql://user:pass@prod-db.abc.us-east-1.rds.amazonaws.com/flowzen_isolated_test",
      "postgresql://user:pass@db.proj.supabase.co/flowzen_isolated_test",
      "postgresql://user:pass@custom-remote-db.example.com/flowzen_isolated_test",
      "postgresql://user:pass@10.20.30.40:5432/flowzen_isolated_test",
    ];

    for (const url of remoteUrls) {
      expect(() =>
        assertSafeIsolatedTestDatabase(url, {
          label: "TEST_DATABASE_URL",
          forbiddenEnvFiles: [],
          isolatedTestInstanceFlag: "true",
        })
      ).toThrowError(DatabaseIsolationError);
    }

    // Even when FLOWZEN_APPROVED_TEST_DB_HOST is set, Neon/cloud providers remain blocked
    expect(() =>
      assertSafeIsolatedTestDatabase(
        "postgresql://user:pass@ep-xyz.neon.tech/flowzen_isolated_test",
        {
          label: "TEST_DATABASE_URL",
          forbiddenEnvFiles: [],
          isolatedTestInstanceFlag: "true",
          approvedTestHost: "ep-xyz.neon.tech",
        }
      )
    ).toThrowError(/forbidden cloud\/managed database host/i);
  });

  it("rejects localhost or a 'test' substring alone without strict isolation proof", () => {
    expect(() =>
      assertSafeIsolatedTestDatabase(
        "postgresql://postgres:secret@localhost:5432/test",
        {
          label: "TEST_DATABASE_URL",
          forbiddenEnvFiles: [],
          isolatedTestInstanceFlag: "true",
        }
      )
    ).toThrowError(/lacks strict isolation proof/i);

    expect(() =>
      assertSafeIsolatedTestDatabase(
        "postgresql://postgres:secret@localhost:5432/flowzen_isolated_test",
        {
          label: "TEST_DATABASE_URL",
          forbiddenEnvFiles: [],
          isolatedTestInstanceFlag: "false",
        }
      )
    ).toThrowError(/lacks strict isolation proof/i);
  });

  it("rejects shared, development, staging, and production database names", () => {
    const forbiddenUrls = [
      "postgresql://pg:pg@localhost:5433/postgres",
      "postgresql://pg:pg@localhost:5433/todo_db",
      "postgresql://pg:pg@localhost:5433/flowzen_dev",
      "postgresql://pg:pg@localhost:5433/flowzen_prod",
      "postgresql://pg:pg@localhost:5433/flowzen_staging",
    ];

    for (const url of forbiddenUrls) {
      expect(() =>
        assertSafeIsolatedTestDatabase(url, {
          label: "TEST_DATABASE_URL",
          forbiddenEnvFiles: [],
          isolatedTestInstanceFlag: "true",
        })
      ).toThrowError(/forbidden shared, development, staging, or production/i);
    }
  });

  it("rejects collisions with server/.env across any schema on the same database", () => {
    const fakeDevEnv = createTempEnvFile(
      'DATABASE_URL="postgresql://dev:devpass@localhost:5433/flowzen_isolated_test?schema=custom_dev"\n'
    );

    expect(() =>
      assertSafeIsolatedTestDatabase(
        "postgresql://test:testpass@localhost:5433/flowzen_isolated_test?schema=vitest_worker_1",
        {
          label: "TEST_DATABASE_URL",
          forbiddenEnvFiles: [fakeDevEnv],
          isolatedTestInstanceFlag: "true",
        }
      )
    ).toThrowError(/collides with configured non-test target/i);

    expect(() =>
      assertSafeIsolatedTestDatabase(
        "postgresql://pg:pg@localhost:5433/flowzen_isolated_test",
        {
          label: "TEST_DATABASE_URL",
          existingDatabaseUrl:
            "postgresql://other:pass@localhost:5433/flowzen_isolated_test",
          forbiddenEnvFiles: [],
          isolatedTestInstanceFlag: "true",
        }
      )
    ).toThrowError(/same database target as DATABASE_URL/i);
  });

  it("accepts a genuine allowlisted local or test-container target distinct from .env", () => {
    const fakeProdEnv = createTempEnvFile(
      'DATABASE_URL="postgresql://user:pass@ep-prod.neon.tech/todo_db"\nDIRECT_URL="postgresql://user:pass@ep-prod.neon.tech/todo_db"\n'
    );

    const signature = assertSafeIsolatedTestDatabase(
      "postgresql://pg:pgpass@localhost:5433/flowzen_isolated_test",
      {
        label: "TEST_DATABASE_URL",
        existingDatabaseUrl: "postgresql://user:pass@ep-prod.neon.tech/todo_db",
        forbiddenEnvFiles: [fakeProdEnv],
        isolatedTestInstanceFlag: "true",
      }
    );

    expect(signature).toEqual({
      host: "localhost",
      port: "5433",
      database: "flowzen_isolated_test",
      schema: "public",
    });
  });

  it("redacts database passwords from diagnostic messages", () => {
    const errorSafe = sanitizeDatabaseUrl(
      "postgresql://admin:UltraSecretPassword123@localhost:5432/todo_db"
    );
    expect(errorSafe).not.toContain("UltraSecretPassword123");
    expect(errorSafe).toBe("postgresql://[redacted]@localhost:5432/todo_db");
  });

  it("blocks dotenv.config({ override: true }) even after vi.resetModules() and deleted keys", async () => {
    const fakeProdEnv = createTempEnvFile(
      [
        'DATABASE_URL="postgresql://prod:prodpass@ep-prod.neon.tech/todo_db"',
        'GEMINI_API_KEY="AIzaFakeProdKeyShouldNeverLoad"',
        'LANGFUSE_SECRET_KEY="sk-lf-fake-secret"',
      ].join("\n")
    );

    neutralizeDotenvLoading();
    vi.resetModules();

    // Even if a test deletes an env var and reloads dotenv with override: true,
    // the persistent Vitest dotenv guard must block credential restoration.
    delete process.env.GEMINI_API_KEY;
    const freshDotenv = await import("dotenv");
    freshDotenv.config({ path: fakeProdEnv, override: true });
    dotenv.config({ path: fakeProdEnv, override: true });

    expect(process.env.DATABASE_URL).not.toContain("neon.tech");
    expect(process.env.GEMINI_API_KEY).toBeUndefined();
    expect(process.env.LANGFUSE_SECRET_KEY).toBe("");

    const { env } = await import("../../../src/config/env");
    expect(env.NODE_ENV).toBe("test");
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.LANGFUSE_SECRET_KEY).toBeUndefined();
    expect(env.DATABASE_URL).toContain("invalid.unit.flowzen.local");
  });

  it("prevents premature Prisma initialization when integration guard has not verified an isolated DB", async () => {
    initializeUnitTestEnv();

    await expect(getTestPrisma()).rejects.toThrowError(
      /Attempted to initialize Prisma without verified isolated integration test credentials/i
    );
  });

  it("allows restoreDotenvForGuardTests only within controlled guard tests", () => {
    restoreDotenvForGuardTests();
    neutralizeDotenvLoading();
    expect(process.env.NODE_ENV).toBe("test");
  });
});
