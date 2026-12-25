import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { assertIntegrationEnvVerified } from "./env-guard";

export interface ScopedCleanupTarget {
  userIds?: string[];
  workspaceIds?: string[];
  taskIds?: string[];
}

let lazyPrismaClient: PrismaClient | null = null;

/**
 * Guarded lazy Prisma accessor: prevents top-level module evaluation from connecting
 * to or loading Prisma/env before database isolation validation has passed.
 */
export async function getTestPrisma(): Promise<PrismaClient> {
  assertIntegrationEnvVerified();

  if (!lazyPrismaClient) {
    const prismaModule = await import("../../src/config/prisma");
    lazyPrismaClient = prismaModule.prisma;
  }

  return lazyPrismaClient;
}

export function resetLazyTestPrismaForTesting(): void {
  lazyPrismaClient = null;
}

export function uniqueTestSuffix(): string {
  return `${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
}

export function uniqueTestEmail(prefix: string = "test"): string {
  return `${prefix}_${uniqueTestSuffix()}@flowzen.test`;
}

/**
 * Deletes only entities created by the current test scope in FK-safe order.
 * Never truncates tables or removes unrelated/historical records.
 */
export async function cleanupScopedTestRecords({
  userIds = [],
  workspaceIds = [],
  taskIds = [],
}: ScopedCleanupTarget): Promise<void> {
  const prisma = await getTestPrisma();

  if (workspaceIds.length > 0) {
    await prisma.aITraceLog.deleteMany({
      where: { workspaceId: { in: workspaceIds } },
    });
    await prisma.taskEmbedding.deleteMany({
      where: { task: { workspaceId: { in: workspaceIds } } },
    });
    await prisma.taskActivity.deleteMany({
      where: { workspaceId: { in: workspaceIds } },
    });
    await prisma.task.deleteMany({
      where: { workspaceId: { in: workspaceIds } },
    });
    await prisma.workspaceMember.deleteMany({
      where: { workspaceId: { in: workspaceIds } },
    });
    await prisma.workspace.deleteMany({
      where: { id: { in: workspaceIds } },
    });
  }

  if (taskIds.length > 0) {
    await prisma.taskEmbedding.deleteMany({
      where: { taskId: { in: taskIds } },
    });
    await prisma.taskActivity.deleteMany({
      where: {
        OR: [{ taskId: { in: taskIds } }, { taskIdSnapshot: { in: taskIds } }],
      },
    });
    await prisma.task.deleteMany({
      where: { id: { in: taskIds } },
    });
  }

  if (userIds.length > 0) {
    await prisma.aITraceLog.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.taskActivity.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.task.deleteMany({
      where: { ownerId: { in: userIds } },
    });
    await prisma.workspaceMember.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.workspace.deleteMany({
      where: { ownerId: { in: userIds } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: userIds } },
    });
  }
}

export async function disconnectTestPrisma(): Promise<void> {
  if (lazyPrismaClient) {
    await lazyPrismaClient.$disconnect();
    lazyPrismaClient = null;
  }
}
