-- AlterTable: Add nullable workspaceId column to task_activities
ALTER TABLE "task_activities" ADD COLUMN "workspaceId" TEXT;

-- Backfill workspaceId from tasks where taskId is available
UPDATE "task_activities" ta
SET "workspaceId" = t."workspaceId"
FROM "tasks" t
WHERE ta."taskId" = t."id"
  AND ta."workspaceId" IS NULL;

-- Backfill workspaceId from metadata JSON where valid and references an existing workspace
UPDATE "task_activities" ta
SET "workspaceId" = (ta."metadata"->>'workspaceId')
WHERE ta."workspaceId" IS NULL
  AND ta."metadata" IS NOT NULL
  AND ta."metadata"->>'workspaceId' IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "workspaces" w
    WHERE w."id" = (ta."metadata"->>'workspaceId')
  );

-- CreateIndex
CREATE INDEX "task_activities_workspaceId_idx" ON "task_activities"("workspaceId");

-- AddForeignKey
ALTER TABLE "task_activities" ADD CONSTRAINT "task_activities_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE SET NULL ON UPDATE CASCADE;
