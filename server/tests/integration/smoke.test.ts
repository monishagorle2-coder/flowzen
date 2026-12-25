import { afterAll, describe, expect, it } from "vitest";
import app from "@/app";
import { disconnectTestPrisma, getTestPrisma } from "../setup/db-helpers";
import { createHttpTestClient } from "../setup/http-helpers";

/**
 * Integration infrastructure smoke test.
 * Guarded by integration-env.ts: refuses execution unless explicit isolated
 * TEST_DATABASE_URL and TEST_DIRECT_URL are provided.
 */
describe("Backend Integration Infrastructure Smoke Test", () => {
  const client = createHttpTestClient(app);

  afterAll(async () => {
    await disconnectTestPrisma();
  });

  it("serves /api/health via Supertest and verifies isolated PostgreSQL connectivity", async () => {
    const res = await client.get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");

    const prisma = await getTestPrisma();
    const dbCheck = await prisma.$queryRaw<Array<{ ok: number }>>`SELECT 1 AS ok`;
    expect(dbCheck[0]?.ok).toBe(1);
  });
});
