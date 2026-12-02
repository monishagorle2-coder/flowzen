import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AIService } from "./ai.service";
import { TelemetryService } from "../telemetry/telemetry.service";
import {
  DuplicateCheckInput,
  DuplicateCheckResponseData,
  DuplicateMatch,
} from "../task/task.schema";

const ASCII_WHITESPACE_BOUNDARIES = /^[ \t\r\n\v\f]+|[ \t\r\n\v\f]+$/g;
const ASCII_WHITESPACE_INTERNAL = /[ \t\r\n\v\f]+/g;

/**
 * Normalizes title whitespace using strictly the six canonical ASCII whitespace characters:
 * space (0x20), tab (\t), newline (\n), carriage return (\r), vertical tab (\v), form feed (\f).
 *
 * Unicode whitespace (e.g. \u00A0) and all punctuation are preserved verbatim.
 * Lowercasing is intentionally omitted: PostgreSQL LOWER() is the sole authority
 * for case-insensitive equality.
 */
export function normalizeTitleWhitespace(title: string): string {
  return title
    .replace(ASCII_WHITESPACE_BOUNDARIES, "")
    .replace(ASCII_WHITESPACE_INTERNAL, " ");
}

/**
 * Escapes characters that have special meaning in PostgreSQL LIKE/ILIKE patterns.
 */
export function escapeLikePattern(str: string): string {
  return str.replace(/([%_\\])/g, "\\$1");
}

/**
 * Escapes characters that have special meaning in PostgreSQL to_tsquery.
 */
export function escapeTsQueryToken(token: string): string {
  return token.replace(/[^a-zA-Z0-9_]/g, "");
}

/**
 * Extracts distinct query tokens for full-text search and wildcard ILIKE matching.
 */
export function extractQueryTokens(title: string, description?: string | null): string[] {
  const combined = `${title} ${description || ""}`;
  const rawTokens = combined
    .toLowerCase()
    .split(/[^a-zA-Z0-9_\-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 || (t.length === 1 && /^[a-zA-Z0-9]$/.test(t)));

  return Array.from(new Set(rawTokens)).slice(0, 20);
}

interface SemanticCandidateRow {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  updatedAt: Date;
  semanticScore: number;
}

interface LexicalCandidateRow {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  updatedAt: Date;
  isExactTitleMatch: boolean;
}

interface MergedCandidate {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  updatedAt: Date;
  semanticScore: number | null;
  isExactTitleMatch: boolean;
}

export class DuplicateDetectionService {
  /**
   * Performs workspace-scoped hybrid duplicate detection for a given task title and description.
   * Preview-only and read-only: does not modify or create tasks.
   */
  public static async findDuplicates(
    workspaceId: string,
    input: DuplicateCheckInput,
    signal?: AbortSignal,
    traceContext?: { userId?: string | null }
  ): Promise<DuplicateCheckResponseData> {
    const startTime = Date.now();
    const threshold = input.threshold ?? 0.8;
    const limit = input.limit ?? 5;
    const excludeTaskId = input.excludeTaskId ?? null;

    // Check cancellation boundary 1: before AI provider invocation
    if (signal?.aborted) {
      return {
        matches: [],
        metadata: {
          evaluatedCount: 0,
          source: "HYBRID",
          hasEmbedding: false,
          executionTimeMs: Date.now() - startTime,
        },
      };
    }

    // 1. Prepare canonical text for embedding generation
    const canonicalText = input.description
      ? `${input.title.trim()}\n${input.description.trim()}`
      : input.title.trim();

    // 2. Generate embedding via AIService (safely outside any DB transaction)
    let queryEmbedding: number[] | null = null;
    let hasEmbedding = false;
    let embeddingMetrics: {
      totalTokens: number;
      errorCategory: string | null;
      modelUsed: string;
    } = {
      totalTokens: 0,
      errorCategory: null,
      modelUsed: "gemini-embedding-001",
    };

    try {
      const embeddingResult = await AIService.getInstance().generateTaskEmbedding(
        canonicalText,
        {
          signal,
          timeoutMs: 3000,
          skipTelemetry: true,
          onMetrics: (m) => {
            embeddingMetrics = m;
          },
        }
      );
      if (embeddingResult.status === "SUCCESS" && embeddingResult.embedding) {
        queryEmbedding = embeddingResult.embedding;
        hasEmbedding = true;
      }
    } catch {
      // Graceful fallback to lexical search if AI fails, times out, or circuit breaker is open
      queryEmbedding = null;
      hasEmbedding = false;
      embeddingMetrics.errorCategory = "PROVIDER_ERROR";
    }

    const source: "HYBRID" | "LEXICAL_ONLY" = hasEmbedding ? "HYBRID" : "LEXICAL_ONLY";

    // Check cancellation boundary 2: after AI provider, before DB queries
    if (signal?.aborted) {
      return {
        matches: [],
        metadata: {
          evaluatedCount: 0,
          source,
          hasEmbedding,
          executionTimeMs: Date.now() - startTime,
        },
      };
    }

    // 3. Prepare parameters for Lexical candidate query
    const normalizedQueryTitle = normalizeTitleWhitespace(input.title);
    const queryTokens = extractQueryTokens(input.title, input.description);
    const wildcardPatterns = queryTokens.map((t) => `%${escapeLikePattern(t)}%`);

    const validTsTokens = queryTokens
      .map((t) => escapeTsQueryToken(t))
      .filter((t) => t.length > 0);
    const orTsQuery = validTsTokens.length > 0 ? validTsTokens.join(" | ") : "placeholder";
    const hasTsQuery = validTsTokens.length > 0;
    const hasWildcards = wildcardPatterns.length > 0;
    const tokenCount = Math.max(1, queryTokens.length);

    // 4. Execute queries
    let semanticRows: SemanticCandidateRow[] = [];
    let lexicalRows: LexicalCandidateRow[] = [];

    // Channel A: Semantic search (if embedding was generated)
    if (queryEmbedding) {
      try {
        const vectorParam = `[${queryEmbedding.join(",")}]`;
        semanticRows = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          await tx.$executeRawUnsafe("SET LOCAL hnsw.ef_search = 100");
          return (await tx.$queryRawUnsafe(
            `
            SELECT
              t."id",
              t."title",
              t."description",
              t."status",
              t."priority",
              t."updatedAt",
              (1 - (te."embedding" <=> $1::vector))::float AS "semanticScore"
            FROM "tasks" t
            JOIN "task_embeddings" te ON te."taskId" = t."id"
            WHERE t."workspaceId" = $2
              AND ($3::text IS NULL OR t."id" <> $3)
            ORDER BY (te."embedding" <=> $1::vector) ASC
            LIMIT 20;
            `,
            vectorParam,
            workspaceId,
            excludeTaskId
          )) as SemanticCandidateRow[];
        });
      } catch (err) {
        console.error("[DuplicateDetection] Semantic search error:", err);
        semanticRows = [];
      }
    }

    // Check cancellation boundary 3: between DB operations
    if (signal?.aborted) {
      return {
        matches: [],
        metadata: {
          evaluatedCount: 0,
          source,
          hasEmbedding,
          executionTimeMs: Date.now() - startTime,
        },
      };
    }

    // Channel B: Lexical search
    try {
      lexicalRows = (await prisma.$queryRawUnsafe(
        `
        WITH query_tokens AS (
          SELECT unnest($4::text[]) AS pattern
        )
        SELECT
          t."id",
          t."title",
          t."description",
          t."status",
          t."priority",
          t."updatedAt",
          (
            LOWER(
              REGEXP_REPLACE(
                REGEXP_REPLACE(t."title", E'^[ \\t\\r\\n\\v\\f]+|[ \\t\\r\\n\\v\\f]+$', '', 'g'),
                E'[ \\t\\r\\n\\v\\f]+',
                ' ',
                'g'
              )
            ) = LOWER($5)
          ) AS "isExactTitleMatch"
        FROM "tasks" t
        WHERE t."workspaceId" = $2
          AND ($3::text IS NULL OR t."id" <> $3)
          AND (
            LOWER(
              REGEXP_REPLACE(
                REGEXP_REPLACE(t."title", E'^[ \\t\\r\\n\\v\\f]+|[ \\t\\r\\n\\v\\f]+$', '', 'g'),
                E'[ \\t\\r\\n\\v\\f]+',
                ' ',
                'g'
              )
            ) = LOWER($5)
            OR (
              $7::boolean = true AND
              to_tsvector('english', COALESCE(t."title", '') || ' ' || COALESCE(t."description", '')) @@ to_tsquery('english', $1)
            )
            OR (
              $8::boolean = true AND (
                t."title" ILIKE ANY($4::text[])
                OR t."description" ILIKE ANY($4::text[])
              )
            )
          )
        ORDER BY
          (CASE WHEN LOWER(
            REGEXP_REPLACE(
              REGEXP_REPLACE(t."title", E'^[ \\t\\r\\n\\v\\f]+|[ \\t\\r\\n\\v\\f]+$', '', 'g'),
              E'[ \\t\\r\\n\\v\\f]+',
              ' ',
              'g'
            )
          ) = LOWER($5) THEN 1 ELSE 0 END) DESC,
          (
            (
              2.0 * (SELECT COUNT(*) FROM query_tokens WHERE t."title" ILIKE pattern) +
              1.0 * (SELECT COUNT(*) FROM query_tokens WHERE t."description" ILIKE pattern)
            ) / GREATEST(1.0, 3.0 * $6::float)
          ) DESC,
          COALESCE(
            ts_rank_cd(
              to_tsvector('english', COALESCE(t."title", '') || ' ' || COALESCE(t."description", '')),
              to_tsquery('english', $1)
            ),
            0.0
          ) DESC,
          t."updatedAt" DESC,
          t."id" ASC
        LIMIT 20;
        `,
        orTsQuery,
        workspaceId,
        excludeTaskId,
        wildcardPatterns,
        normalizedQueryTitle,
        tokenCount,
        hasTsQuery,
        hasWildcards
      )) as LexicalCandidateRow[];
    } catch (err) {
      console.error("[DuplicateDetection] Lexical search error:", err);
      lexicalRows = [];
    }

    // Check cancellation boundary 4: after DB queries
    if (signal?.aborted) {
      return {
        matches: [],
        metadata: {
          evaluatedCount: 0,
          source,
          hasEmbedding,
          executionTimeMs: Date.now() - startTime,
        },
      };
    }

    // 5. Merge candidates from Channel A and Channel B
    const candidateMap = new Map<string, MergedCandidate>();

    for (const r of lexicalRows) {
      candidateMap.set(r.id, {
        id: r.id,
        title: r.title,
        description: r.description,
        status: r.status,
        priority: r.priority,
        updatedAt: r.updatedAt,
        semanticScore: null,
        isExactTitleMatch: Boolean(r.isExactTitleMatch),
      });
    }

    for (const r of semanticRows) {
      const existing = candidateMap.get(r.id);
      if (existing) {
        existing.semanticScore = r.semanticScore;
      } else {
        candidateMap.set(r.id, {
          id: r.id,
          title: r.title,
          description: r.description,
          status: r.status,
          priority: r.priority,
          updatedAt: r.updatedAt,
          semanticScore: r.semanticScore,
          isExactTitleMatch: false,
        });
      }
    }

    const totalEvaluated = candidateMap.size;
    const LEXICAL_THRESHOLD = Math.min(0.65, threshold);
    const SEMANTIC_THRESHOLD = threshold;

    // 6. Score and classify candidates
    const qualifiedMatches: DuplicateMatch[] = [];

    const queryTitleTokens = new Set(extractQueryTokens(input.title));
    const queryDescTokens = new Set(extractQueryTokens(input.description || ""));

    for (const candidate of candidateMap.values()) {
      // Calculate in-memory lexical overlap score
      let lexicalScore = 0;
      const candidateTitleTokens = new Set(extractQueryTokens(candidate.title));
      const candidateDescTokens = new Set(extractQueryTokens(candidate.description || ""));

      let titleMatchCount = 0;
      for (const qt of queryTitleTokens) {
        if (candidateTitleTokens.has(qt)) titleMatchCount++;
      }
      const titleOverlap = queryTitleTokens.size > 0 ? titleMatchCount / queryTitleTokens.size : 0;

      if (queryDescTokens.size > 0) {
        let descMatchCount = 0;
        for (const qd of queryDescTokens) {
          if (candidateDescTokens.has(qd)) descMatchCount++;
        }
        const descOverlap = descMatchCount / queryDescTokens.size;
        lexicalScore = 0.6 * titleOverlap + 0.4 * descOverlap;
      } else {
        let descMatchCount = 0;
        for (const qt of queryTitleTokens) {
          if (candidateDescTokens.has(qt)) descMatchCount++;
        }
        const descBonus = queryTitleTokens.size > 0 ? (0.2 * descMatchCount) / queryTitleTokens.size : 0;
        lexicalScore = Math.min(1.0, titleOverlap + descBonus);
      }

      const semanticScore = candidate.semanticScore;
      const semanticPass = semanticScore !== null && semanticScore >= SEMANTIC_THRESHOLD;
      const lexicalPass = lexicalScore >= LEXICAL_THRESHOLD;
      const isExact = candidate.isExactTitleMatch;

      // Determine qualification and match classification
      let matchType: "SEMANTIC" | "LEXICAL" | "HYBRID" | "EXACT_TITLE" | null = null;
      let finalSimilarity = 0;

      if (isExact) {
        // Exact title match override: guaranteed qualification
        if (semanticPass && lexicalPass) {
          matchType = "HYBRID";
          finalSimilarity = 0.6 * (semanticScore ?? 1.0) + 0.4 * lexicalScore;
        } else if (semanticPass) {
          matchType = "SEMANTIC";
          finalSimilarity = semanticScore ?? 0.95;
        } else if (lexicalPass) {
          matchType = "LEXICAL";
          finalSimilarity = lexicalScore;
        } else {
          matchType = "EXACT_TITLE";
          finalSimilarity = 0.95;
        }
        // Force minimum similarity of 0.95 for exact title matches
        finalSimilarity = Math.max(0.95, finalSimilarity);
      } else if (semanticPass && lexicalPass) {
        matchType = "HYBRID";
        finalSimilarity = 0.6 * (semanticScore ?? 0) + 0.4 * lexicalScore;
      } else if (semanticPass) {
        matchType = "SEMANTIC";
        finalSimilarity = semanticScore ?? 0;
      } else if (lexicalPass) {
        matchType = "LEXICAL";
        finalSimilarity = lexicalScore;
      }

      if (matchType !== null) {
        qualifiedMatches.push({
          id: candidate.id,
          title: candidate.title,
          description: candidate.description,
          status: candidate.status,
          priority: candidate.priority,
          similarity: Number(Math.min(1.0, finalSimilarity).toFixed(4)),
          matchType,
        });
      }
    }

    // 7. Sort by similarity DESC, updatedAt DESC, id ASC, and slice to requested limit
    qualifiedMatches.sort((a, b) => {
      if (b.similarity !== a.similarity) {
        return b.similarity - a.similarity;
      }
      const aCandidate = candidateMap.get(a.id);
      const bCandidate = candidateMap.get(b.id);
      const aTime = aCandidate ? new Date(aCandidate.updatedAt).getTime() : 0;
      const bTime = bCandidate ? new Date(bCandidate.updatedAt).getTime() : 0;
      if (bTime !== aTime) {
        return bTime - aTime;
      }
      return a.id.localeCompare(b.id);
    });

    const finalMatches = qualifiedMatches.slice(0, limit);
    const executionTimeMs = Date.now() - startTime;
    const topSimilarity =
      finalMatches.length > 0 ? finalMatches[0].similarity : null;

    if (workspaceId) {
      TelemetryService.recordTraceNonBlocking({
        traceContext: {
          workspaceId,
          userId: traceContext?.userId ?? null,
        },
        operationType: "duplicate_check",
        provider: hasEmbedding ? "hybrid" : "lexical",
        modelUsed: hasEmbedding ? embeddingMetrics.modelUsed : "lexical-only",
        promptVersion: "duplicate_detection_v1",
        latencyMs: executionTimeMs,
        totalTokens: embeddingMetrics.totalTokens,
        confidenceScore: topSimilarity,
        similarityScore: topSimilarity,
        fallbackUsed: !hasEmbedding,
        outcome: hasEmbedding ? "SUCCESS" : "FALLBACK",
        errorCategory: hasEmbedding
          ? null
          : embeddingMetrics.errorCategory || "UNAVAILABLE",
        metadata: {
          source,
          evaluatedCount: totalEvaluated,
          matchCount: finalMatches.length,
        },
      });
    }

    return {
      matches: finalMatches,
      metadata: {
        evaluatedCount: totalEvaluated,
        source,
        hasEmbedding,
        executionTimeMs,
      },
    };
  }
}
