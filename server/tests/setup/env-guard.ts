import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

export class DatabaseIsolationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseIsolationError";
  }
}

export interface DatabaseSignature {
  host: string;
  port: string;
  database: string;
  schema: string;
}

export interface ValidateTestDatabaseOptions {
  label: "TEST_DATABASE_URL" | "TEST_DIRECT_URL";
  existingDatabaseUrl?: string;
  existingDirectUrl?: string;
  forbiddenEnvFiles?: string[];
  isolatedTestInstanceFlag?: string;
  approvedTestHost?: string;
}

const SERVER_ROOT = path.resolve(__dirname, "../..");

const DEFAULT_FORBIDDEN_ENV_FILES = [
  path.join(SERVER_ROOT, ".env"),
  path.join(SERVER_ROOT, ".env.local"),
  path.join(SERVER_ROOT, ".env.development"),
  path.join(SERVER_ROOT, ".env.production"),
];

/**
 * Strict allowlist of local loopback and explicitly designated disposable test-container hosts.
 * Arbitrary remote hosts are rejected regardless of isolation flags.
 */
const ALLOWED_LOCAL_AND_CONTAINER_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "::1",
  "[::1]",
  "flowzen-test-db",
  "postgres-test",
  "test-postgres",
  "test-db",
]);

/**
 * Cloud / managed host suffixes that are always rejected even if passed as an override.
 */
const FORBIDDEN_CLOUD_HOST_PATTERNS = [
  /(?:^|\.)neon\.tech$/i,
  /(?:^|\.)render\.com$/i,
  /(?:^|\.)rds\.amazonaws\.com$/i,
  /(?:^|\.)supabase\.(?:co|com)$/i,
  /(?:^|\.)railway\.app$/i,
  /(?:^|\.)herokuapp\.com$/i,
  /(?:^|\.)elephantsql\.com$/i,
  /(?:^|\.)postgres\.database\.azure\.com$/i,
  /(?:^|\.)sql\.goog$/i,
  /(?:^|\.)ondigitalocean\.com$/i,
  /(?:^|\.)aivencloud\.com$/i,
  /(?:^|\.)fly\.dev$/i,
  /(?:^|\.)cockroachlabs\.cloud$/i,
];

const FORBIDDEN_EXACT_DB_NAMES = new Set([
  "postgres",
  "template0",
  "template1",
  "todo_db",
  "flowzen",
  "thiranex",
]);

const FORBIDDEN_ENV_TOKENS_REGEX =
  /(?:^|[_-])(prod|production|staging|dev|development|primary|main)(?:$|[_-])/i;
const STRICT_ISOLATED_DB_NAME_REGEX = /^flowzen_isolated_test(?:_[a-z0-9]+)*$/i;
const STRICT_ISOLATED_SCHEMA_REGEX = /^vitest_[a-z0-9_]+$/i;

const DOTENV_LOCK_SYMBOL = "__FLOWZEN_DOTENV_LOCKED__";
const INTEGRATION_VERIFIED_SYMBOL = "__FLOWZEN_INTEGRATION_ENV_VERIFIED__";

const PROTECTED_ENV_KEYS = [
  "NODE_ENV",
  "PORT",
  "CLIENT_URL",
  "DATABASE_URL",
  "DIRECT_URL",
  "TEST_DATABASE_URL",
  "TEST_DIRECT_URL",
  "JWT_SECRET",
  "JWT_EXPIRES_IN",
  "GEMINI_API_KEY",
  "AI_MODEL_FAST",
  "AI_MODEL_COMPLEX",
  "AI_MODEL_FALLBACK",
  "GEMINI_EMBEDDING_MODEL",
  "LANGFUSE_PUBLIC_KEY",
  "LANGFUSE_SECRET_KEY",
  "LANGFUSE_BASE_URL",
  "LANGFUSE_HOST",
  "LANGFUSE_TRACING_ENVIRONMENT",
] as const;

let originalDotenvConfig: typeof dotenv.config | null = null;
let dotenvPatched = false;

function getGlobalFlags(): Record<string, unknown> {
  return globalThis as unknown as Record<string, unknown>;
}

export function isDotenvLocked(): boolean {
  return getGlobalFlags()[DOTENV_LOCK_SYMBOL] === true;
}

export function isIntegrationEnvVerified(): boolean {
  return getGlobalFlags()[INTEGRATION_VERIFIED_SYMBOL] === true;
}

export function resetIntegrationEnvVerificationFlag(): void {
  getGlobalFlags()[INTEGRATION_VERIFIED_SYMBOL] = false;
}

/**
 * Redacts user credentials from a PostgreSQL URL so diagnostics never expose secrets.
 */
export function sanitizeDatabaseUrl(rawUrl?: string | null): string {
  if (!rawUrl || !rawUrl.trim()) {
    return "<unset>";
  }
  try {
    const parsed = new URL(rawUrl.trim());
    const portPart = parsed.port ? `:${parsed.port}` : "";
    const schema = parsed.searchParams.get("schema");
    const schemaPart = schema ? `?schema=${schema}` : "";
    return `${parsed.protocol}//[redacted]@${parsed.hostname}${portPart}${parsed.pathname}${schemaPart}`;
  } catch {
    return "<invalid-url>";
  }
}

export function extractDatabaseSignature(rawUrl: string): DatabaseSignature {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new DatabaseIsolationError(
      `Invalid database URL format (${sanitizeDatabaseUrl(rawUrl)}).`
    );
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new DatabaseIsolationError(
      `Unsupported database protocol "${parsed.protocol}" (${sanitizeDatabaseUrl(rawUrl)}). Expected postgres:// or postgresql://.`
    );
  }

  const host = parsed.hostname.toLowerCase();
  const database = parsed.pathname.replace(/^\/+/, "");
  const port = parsed.port || "5432";
  const schema = (parsed.searchParams.get("schema") || "public").toLowerCase();

  if (!host || !database) {
    throw new DatabaseIsolationError(
      `Database URL must include both hostname and database name (${sanitizeDatabaseUrl(rawUrl)}).`
    );
  }

  return { host, port, database, schema };
}

/**
 * Any two targets on the same host, port, and database collide regardless of schema,
 * because DDL triggers, pgvector extensions, and cluster globals share the database boundary.
 */
export function signaturesCollide(a: DatabaseSignature, b: DatabaseSignature): boolean {
  return (
    a.host === b.host &&
    a.port === b.port &&
    a.database.toLowerCase() === b.database.toLowerCase()
  );
}

export function readForbiddenTargetsFromEnvFiles(
  envFilePaths: string[] = DEFAULT_FORBIDDEN_ENV_FILES
): Array<{ source: string; signature: DatabaseSignature }> {
  const targets: Array<{ source: string; signature: DatabaseSignature }> = [];

  for (const filePath of envFilePaths) {
    if (!fs.existsSync(filePath)) {
      continue;
    }
    try {
      const content = fs.readFileSync(filePath, "utf8");
      const parsed = dotenv.parse(content);
      for (const key of ["DATABASE_URL", "DIRECT_URL"] as const) {
        const value = parsed[key]?.trim();
        if (!value) continue;
        try {
          targets.push({
            source: `${path.basename(filePath)}:${key}`,
            signature: extractDatabaseSignature(value),
          });
        } catch {
          // Ignore malformed entries in non-test files cleanly
        }
      }
    } catch {
      // Ignore unreadable non-test env files cleanly
    }
  }

  return targets;
}

/**
 * Validates that an integration database URL points strictly to an allowlisted local
 * or explicitly approved disposable test container, rejecting remote hosts, fallback targets,
 * dev/prod names, and ambiguous heuristics.
 */
export function assertSafeIsolatedTestDatabase(
  candidateUrl: string | undefined,
  options: ValidateTestDatabaseOptions
): DatabaseSignature {
  const { label } = options;

  if (!candidateUrl || candidateUrl.trim().length === 0) {
    throw new DatabaseIsolationError(
      `${label} is required for integration tests. Refusing to fall back to DATABASE_URL or DIRECT_URL.`
    );
  }

  const signature = extractDatabaseSignature(candidateUrl);
  const redacted = sanitizeDatabaseUrl(candidateUrl);

  for (const pattern of FORBIDDEN_CLOUD_HOST_PATTERNS) {
    if (pattern.test(signature.host)) {
      throw new DatabaseIsolationError(
        `${label} targets a forbidden cloud/managed database host (${redacted}). Remote cloud and Neon targets are blocked without explicit approval.`
      );
    }
  }

  const approvedExtraHost = (
    options.approvedTestHost ?? process.env.FLOWZEN_APPROVED_TEST_DB_HOST
  )
    ?.trim()
    .toLowerCase();

  const isHostAllowlisted =
    ALLOWED_LOCAL_AND_CONTAINER_HOSTS.has(signature.host) ||
    (Boolean(approvedExtraHost) && signature.host === approvedExtraHost);

  if (!isHostAllowlisted) {
    throw new DatabaseIsolationError(
      `${label} host "${signature.host}" is not on the local/container allowlist (${redacted}). Arbitrary remote database hosts are rejected even when isolation flags are set.`
    );
  }

  const lowerDb = signature.database.toLowerCase();
  if (FORBIDDEN_EXACT_DB_NAMES.has(lowerDb) || FORBIDDEN_ENV_TOKENS_REGEX.test(lowerDb)) {
    throw new DatabaseIsolationError(
      `${label} targets a forbidden shared, development, staging, or production database name (${redacted}).`
    );
  }

  if (FORBIDDEN_ENV_TOKENS_REGEX.test(signature.host)) {
    throw new DatabaseIsolationError(
      `${label} hostname contains a forbidden non-test environment indicator (${redacted}).`
    );
  }

  for (const existing of [
    { name: "DATABASE_URL", val: options.existingDatabaseUrl },
    { name: "DIRECT_URL", val: options.existingDirectUrl },
  ]) {
    if (existing.val && existing.val.trim().length > 0) {
      let existingSig: DatabaseSignature | null = null;
      try {
        existingSig = extractDatabaseSignature(existing.val);
      } catch {
        existingSig = null;
      }
      if (existingSig && signaturesCollide(signature, existingSig)) {
        throw new DatabaseIsolationError(
          `${label} resolves to the same database target as ${existing.name} (${redacted}).`
        );
      }
    }
  }

  const envFileTargets = readForbiddenTargetsFromEnvFiles(options.forbiddenEnvFiles);
  for (const entry of envFileTargets) {
    if (signaturesCollide(signature, entry.signature)) {
      throw new DatabaseIsolationError(
        `${label} collides with configured non-test target ${entry.source} (${redacted}).`
      );
    }
  }

  // Neither localhost nor merely containing "test" is sufficient proof of isolation.
  const hasDedicatedNaming =
    STRICT_ISOLATED_DB_NAME_REGEX.test(lowerDb) ||
    STRICT_ISOLATED_SCHEMA_REGEX.test(signature.schema);

  const isolatedFlag =
    options.isolatedTestInstanceFlag ?? process.env.FLOWZEN_TEST_DB_ISOLATED;
  const hasExplicitIsolatedContainerOrFlag =
    isolatedFlag === "true" ||
    signature.host === "flowzen-test-db" ||
    signature.host === "postgres-test";

  if (!hasDedicatedNaming || !hasExplicitIsolatedContainerOrFlag) {
    throw new DatabaseIsolationError(
      `${label} (${redacted}) lacks strict isolation proof. Use dedicated naming (flowzen_isolated_test* or schema=vitest_*) AND an isolated disposable instance (FLOWZEN_TEST_DB_ISOLATED=true or isolated test container host).`
    );
  }

  return signature;
}

/**
 * Forces external AI and telemetry credentials off in process.env using empty strings
 * so non-override dotenv calls cannot repopulate them from .env files.
 */
export function disableExternalAIServices(): void {
  process.env.GEMINI_API_KEY = "";
  process.env.AI_MODEL_FAST = "";
  process.env.AI_MODEL_COMPLEX = "";
  process.env.AI_MODEL_FALLBACK = "";
  process.env.GEMINI_EMBEDDING_MODEL = "";
  process.env.LANGFUSE_PUBLIC_KEY = "";
  process.env.LANGFUSE_SECRET_KEY = "";
  process.env.LANGFUSE_BASE_URL = "";
  process.env.LANGFUSE_HOST = "";
  process.env.LANGFUSE_TRACING_ENVIRONMENT = "test";
}

/**
 * Neutralizes dotenv.config() using a globalThis lock (checked by Vitest's persistent
 * dotenv mock even across vi.resetModules()) plus in-place patching and DOTENV_CONFIG_PATH.
 */
export function neutralizeDotenvLoading(): void {
  getGlobalFlags()[DOTENV_LOCK_SYMBOL] = true;
  process.env.DOTENV_CONFIG_PATH = path.join(SERVER_ROOT, ".env.test.disabled");

  if (!dotenvPatched) {
    originalDotenvConfig = dotenv.config.bind(dotenv);
    const noopConfig = ((
      _options?: dotenv.DotenvConfigOptions
    ): dotenv.DotenvConfigOutput => {
      return { parsed: {} };
    }) as typeof dotenv.config;

    dotenv.config = noopConfig;
    const defaultObj = (dotenv as unknown as { default?: typeof dotenv }).default;
    if (defaultObj && typeof defaultObj === "object") {
      defaultObj.config = noopConfig;
    }
    dotenvPatched = true;
  }
}

/**
 * Restores dotenv loading exclusively for controlled guard verification tests.
 */
export function restoreDotenvForGuardTests(): void {
  getGlobalFlags()[DOTENV_LOCK_SYMBOL] = false;
  if (dotenvPatched && originalDotenvConfig) {
    dotenv.config = originalDotenvConfig;
    const defaultObj = (dotenv as unknown as { default?: typeof dotenv }).default;
    if (defaultObj && typeof defaultObj === "object") {
      defaultObj.config = originalDotenvConfig;
    }
    dotenvPatched = false;
  }
}

/**
 * Initializes deterministic offline unit-test environment before any app/Prisma import.
 */
export function initializeUnitTestEnv(): void {
  resetIntegrationEnvVerificationFlag();
  process.env.NODE_ENV = "test";
  process.env.PORT = "5199";
  process.env.CLIENT_URL = "http://localhost:3000";
  process.env.JWT_SECRET = "flowzen-unit-test-secret-key-minimum-32-chars";
  process.env.JWT_EXPIRES_IN = "7d";
  process.env.TEST_DATABASE_URL = "";
  process.env.TEST_DIRECT_URL = "";
  // Unroutable synthetic URL satisfies Zod schema without permitting any DB network connection.
  process.env.DATABASE_URL =
    "postgresql://unit:unit@invalid.unit.flowzen.local:5432/flowzen_unit_no_db";
  process.env.DIRECT_URL =
    "postgresql://unit:unit@invalid.unit.flowzen.local:5432/flowzen_unit_no_db";

  disableExternalAIServices();
  neutralizeDotenvLoading();
}

/**
 * Ensures guarded lazy DB initialization cannot proceed without a verified isolated test target.
 */
export function assertIntegrationEnvVerified(): void {
  if (!isIntegrationEnvVerified()) {
    throw new DatabaseIsolationError(
      "Attempted to initialize Prisma without verified isolated integration test credentials. Ensure integration-env setup executed cleanly."
    );
  }
}

/**
 * Validates explicit TEST_DATABASE_URL + TEST_DIRECT_URL, verifies both target the same
 * isolated database identity, and locks process.env before importing Prisma or Express.
 */
export function initializeIntegrationTestEnv(
  overrideEnv?: Partial<
    Record<
      (typeof PROTECTED_ENV_KEYS)[number] | "FLOWZEN_TEST_DB_ISOLATED" | "FLOWZEN_APPROVED_TEST_DB_HOST",
      string | undefined
    >
  >
): { databaseSignature: DatabaseSignature; directSignature: DatabaseSignature } {
  resetIntegrationEnvVerificationFlag();
  const sourceEnv = overrideEnv ?? process.env;

  const existingDatabaseUrl = sourceEnv.DATABASE_URL;
  const existingDirectUrl = sourceEnv.DIRECT_URL;

  const dbSignature = assertSafeIsolatedTestDatabase(sourceEnv.TEST_DATABASE_URL, {
    label: "TEST_DATABASE_URL",
    existingDatabaseUrl,
    existingDirectUrl,
    isolatedTestInstanceFlag: sourceEnv.FLOWZEN_TEST_DB_ISOLATED,
    approvedTestHost: sourceEnv.FLOWZEN_APPROVED_TEST_DB_HOST,
  });

  const directSignature = assertSafeIsolatedTestDatabase(sourceEnv.TEST_DIRECT_URL, {
    label: "TEST_DIRECT_URL",
    existingDatabaseUrl,
    existingDirectUrl,
    isolatedTestInstanceFlag: sourceEnv.FLOWZEN_TEST_DB_ISOLATED,
    approvedTestHost: sourceEnv.FLOWZEN_APPROVED_TEST_DB_HOST,
  });

  if (
    dbSignature.database.toLowerCase() !== directSignature.database.toLowerCase() ||
    dbSignature.schema !== directSignature.schema
  ) {
    throw new DatabaseIsolationError(
      `TEST_DATABASE_URL (${sanitizeDatabaseUrl(sourceEnv.TEST_DATABASE_URL)}) and TEST_DIRECT_URL (${sanitizeDatabaseUrl(sourceEnv.TEST_DIRECT_URL)}) must target the same isolated database and schema.`
    );
  }

  process.env.NODE_ENV = "test";
  process.env.PORT = "5199";
  process.env.CLIENT_URL = sourceEnv.CLIENT_URL || "http://localhost:3000";
  process.env.DATABASE_URL = sourceEnv.TEST_DATABASE_URL!.trim();
  process.env.DIRECT_URL = sourceEnv.TEST_DIRECT_URL!.trim();
  process.env.JWT_SECRET =
    sourceEnv.JWT_SECRET && sourceEnv.JWT_SECRET.length >= 32
      ? sourceEnv.JWT_SECRET
      : "flowzen-integration-test-secret-minimum-32-chars";
  process.env.JWT_EXPIRES_IN = "7d";

  disableExternalAIServices();
  neutralizeDotenvLoading();
  getGlobalFlags()[INTEGRATION_VERIFIED_SYMBOL] = true;

  return { databaseSignature: dbSignature, directSignature };
}
