-- Ensure pgvector extension is present
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateTable
CREATE TABLE "task_embeddings" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "embedding" vector(768) NOT NULL,
    "model" TEXT NOT NULL DEFAULT 'gemini-embedding-001',
    "dimensions" INTEGER NOT NULL DEFAULT 768,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "task_embeddings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "task_embeddings_taskId_key" ON "task_embeddings"("taskId");

-- CreateIndex
CREATE INDEX "task_embeddings_embedding_hnsw_idx" ON "task_embeddings" USING hnsw ("embedding" vector_cosine_ops);

-- AddForeignKey
ALTER TABLE "task_embeddings" ADD CONSTRAINT "task_embeddings_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
