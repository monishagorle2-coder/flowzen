# Flowzen

> **Flowzen — an AI-powered collaborative task-management workspace.**  
> *Work together. Move forward.*

Flowzen is a collaborative task management workspace engineered with multi-user workspace isolation, real-time synchronization, natural-language Smart Capture parsing, task decomposition, duplicate detection, and live local LLMOps observability.

---

## Architecture & Technology Stack

Flowzen is structured as an npm workspaces monorepo containing distinct frontend and backend boundaries:

* **`/client`** (`@flowzen/client`) — Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, Radix UI (`@radix-ui/*`), `@dnd-kit`, and `socket.io-client`.
* **`/server`** (`@flowzen/server`) — Express TypeScript backend, Socket.io real-time engine, Prisma ORM, PostgreSQL with `pgvector`, Gemini/fallback AI orchestration with circuit breakers, and local telemetry with optional Langfuse SDK integration.

### Core Capabilities
* **Authentication & RBAC:** HttpOnly cookie-based JWT authentication (`POST /api/auth/register`, `login`, `logout`, `me`), Origin/CSRF checks, rate limiting, and workspace-level role-based access control (`OWNER`, `ADMIN`, `MEMBER`).
* **Real-Time Collaboration:** Authenticated Socket.io channels with workspace-scoped rooms (`task:created`, `task:updated`, `task:statusChanged`, `task:deleted`, and `ai:trace`).
* **AI Smart Capture & Task Decomposition:** Structured task parsing and subtask breakdown via `AIService` with circuit-breaker protection and deterministic offline heuristic fallback when Gemini API credentials are unset.
* **Duplicate Detection:** Workspace-isolated hybrid semantic (`pgvector` cosine similarity when embeddings are available) and lexical matching with lexical fallback when embedding generation is unavailable.
* **Live AI Ops Telemetry:** Workspace-scoped execution traces persisted in PostgreSQL (`AITraceLog`), streamed in real time via `ai:trace`, and viewable in the AI Ops drawer without requiring remote Langfuse Cloud connectivity.

> **Offline / Local Mode Limitations:** External Gemini (`GEMINI_API_KEY`) and Langfuse Cloud (`LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY`) credentials are not configured by default. Flowzen operates in deterministic offline fallback mode for AI Smart Capture, decomposition, and lexical duplicate detection, and records telemetry locally to PostgreSQL (`AITraceLog`) and Socket.io without live Gemini or Langfuse Cloud connectivity.

---

## Monorepo Structure

```text
Flowzen/ (Project Root)
├── client/                 # Next.js frontend workspace (@flowzen/client)
│   ├── .env.example
│   ├── package.json
│   └── src/
├── server/                 # Express & Prisma backend workspace (@flowzen/server)
│   ├── prisma/
│   ├── prompts/
│   ├── .env.example
│   ├── package-lock.json
│   ├── package.json
│   └── src/
├── .gitignore              # Repository ignore patterns
├── FLOWZEN_MASTER_SPEC.md  # Authoritative technical specification
├── package.json            # Monorepo root npm workspaces configuration
├── package-lock.json       # Root workspace dependency lockfile
└── README.md               # Repository documentation
```

---

## Prerequisites

* **Node.js** (v18+ or v20+ with npm workspaces support)
* **PostgreSQL** with the **`pgvector`** extension enabled (e.g., Neon PostgreSQL)

---

## Installation & Environment Setup

### 1. Install Dependencies
Run from the project root:

```bash
npm install
```

### 2. Configure Environment Files
Copy the example templates without committing your local environment files:

* Copy [server/.env.example](./server/.env.example) to `server/.env`.
* Copy [client/.env.example](./client/.env.example) to `client/.env.local`.

### 3. Environment Variable Reference (Names Only)

#### Backend (`server/.env`)
* **Required:** `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`
* **Server & Auth Configuration:** `PORT`, `NODE_ENV`, `CLIENT_URL`, `JWT_EXPIRES_IN`
* **Optional AI / Gemini Routing:** `GEMINI_API_KEY`, `AI_MODEL_FAST`, `AI_MODEL_COMPLEX`, `AI_MODEL_FALLBACK`, `GEMINI_EMBEDDING_MODEL`, `AI_TIMEOUT_MS`, `AI_MAX_RETRIES`, `AI_CIRCUIT_FAILURE_THRESHOLD`, `AI_CIRCUIT_RESET_TIMEOUT_MS`
* **Optional Langfuse Telemetry:** `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL`, `LANGFUSE_HOST`, `LANGFUSE_TRACING_ENVIRONMENT`

#### Frontend (`client/.env.local`)
* **API & Real-Time Endpoints:** `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL`

---

## Database Setup & Migrations

Run from the `server/` directory (`cd server`):

```bash
# Generate Prisma Client
npx prisma generate

# Apply existing migrations to PostgreSQL
npx prisma migrate deploy

# Validate schema and verify migration status
npx prisma validate
npx prisma migrate status
```

---

## Development, Build & Test Commands

Run from the project root:

```bash
# Development servers (Backend: port 5000, Frontend: port 3000)
npm --prefix server run dev
npm --prefix client run dev

# TypeScript typechecking
npm --prefix server run typecheck
npm --prefix client run typecheck

# Production builds
npm --prefix server run build
npm --prefix client run build

# Start compiled production servers
npm --prefix server run start
npm --prefix client run start
```

### Verification Suites
Local verification scripts under `/scratch/` (gitignored local test harness) run against compiled `server/dist` builds from the `server/` directory after `npm --prefix server run build`:

```bash
cd server
node ../scratch/test_auth_hardened.js
node ../scratch/test_tasks.js
node ../scratch/test_workspace.js
node ../scratch/test_realtime.js
node ../scratch/test_frontend_flow.js
node ../scratch/test_bug_fixes_regression.js
node ../scratch/test_ai_core.js
node ../scratch/test_ai_slice_3_2.js
node ../scratch/test_duplicate_detection.js
node ../scratch/test_circuit_breaker_isolation.js
node ../scratch/test_embedding_provider.js
node ../scratch/test_embedding_service.js
node ../scratch/test_ai_observability.js
node ../scratch/test_ai_ops_ui.js
```

---

## Screenshots

> *Placeholder section: Capture and add final application screenshots before publishing portfolio showcase media.*

* **Login:** `[Screenshot Placeholder — Login View]`
* **Workspace Dashboard:** `[Screenshot Placeholder — Workspace Dashboard]`
* **Kanban Board:** `[Screenshot Placeholder — Workspace Kanban Board]`
* **Smart Capture:** `[Screenshot Placeholder — AI Smart Capture Dialog]`
* **Duplicate Detection:** `[Screenshot Placeholder — Duplicate Detection Warning]`
* **AI Ops:** `[Screenshot Placeholder — Live AI Ops Telemetry Drawer]`

---

## Technical Specification

For the complete technical blueprint, milestone schedule, database schemas, and engineering rules, refer to [FLOWZEN_MASTER_SPEC.md](./FLOWZEN_MASTER_SPEC.md).
