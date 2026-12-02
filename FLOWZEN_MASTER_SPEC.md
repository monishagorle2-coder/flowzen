# FLOWZEN — MASTER PROJECT SPECIFICATION
## AI-Powered Collaborative Task Workspace with Live LLMOps Telemetry
*(Formerly codenamed THIRANEX)*

**Project Deadline:** December 1, 2026  
**Target MVP Completion:** November 29, 2026  
**Final Verification Buffer:** November 30, 2026

**Developer:** Gorle Monisha  
**Academic Background:** Final-year B.Tech Computer Science & Engineering  
**Project Category:** Full-Stack Development | AI Integration | Real-Time Collaboration | LLMOps

---

# 1. PROJECT VISION

Build Flowzen, a production-grade, AI-powered collaborative task management workspace that goes beyond conventional CRUD applications.

The application must combine:

- Secure user authentication and authorization.
- Multi-user workspace collaboration.
- Real-time task synchronization.
- AI-powered natural-language task creation.
- Automatic task decomposition into actionable subtasks.
- Semantic duplicate detection using PostgreSQL pgvector.
- Smart AI model routing and automatic fallback.
- Live LLMOps observability and telemetry.
- Versioned prompt experimentation.
- Immutable task activity history.
- Responsive Kanban and mobile interfaces.

This project must be suitable for professional portfolio presentation and demonstrate real-world engineering practices.

**IMPORTANT STRATEGIC REQUIREMENT:**

Immediately after December 1, this repository's authentication, RBAC, workspace architecture where applicable, Docker configuration, PostgreSQL infrastructure, Prisma setup, reusable middleware, and backend architecture will serve as the foundation for a separate E-Commerce application.

That future application will implement ACID-compliant inventory transactions and Redis caching.

Therefore, design the codebase with modularity, separation of concerns, maintainability, scalability, and reuse in mind.

# 2. DEVELOPMENT WORKFLOW

Follow this development pipeline:

1. Architecture and planning through AI ChatGPT.
2. Implementation through Google Antigravity using precise, milestone-specific prompts.
3. Code review through VS Code.
4. Inspect git diff before accepting significant generated changes.
5. Perform manual security and architectural reviews.
6. Run validation and build checks.
7. Commit each verified milestone to GitHub.

Do not blindly accept AI-generated implementations.

Provide implementation prompts in vertical slices. Avoid generating the entire application in one operation.

# 3. CORE FUNCTIONAL REQUIREMENTS

## 3.1 Authentication and Authorization

Implement:

- User registration.
- Secure login and logout.
- bcrypt password hashing.
- JWT authentication using HTTP-only cookies.
- Secure cookie configuration.
- Protected API routes.
- USER and ADMIN roles.
- Role-based authorization middleware.
- Workspace membership authorization.
- Strict task ownership and workspace permission checks.
- Authentication validation and centralized error handling.

Security requirements:

- Never trust client-supplied user IDs.
- Always derive the authenticated user from verified JWT credentials.
- Never expose password hashes.
- Never store JWT credentials in localStorage.
- Validate all incoming Express request bodies using Zod.
- Keep API secrets in environment variables.
- Maintain `.env.example` without real credentials.

Implement refresh-token rotation if time and architecture permit.

## 3.2 Workspace-Based Collaboration

Extend the original individual task ownership architecture into a multi-user workspace system.

Add these database models:

### Workspace
- id
- name
- description
- ownerId
- createdAt
- updatedAt

### WorkspaceMember
- id
- workspaceId
- userId
- role
- joinedAt

### WorkspaceInvite (optional)
- id
- workspaceId
- email
- tokenHash
- expiresAt
- createdAt

Requirements:

- Users can create workspaces.
- Workspace owners can manage membership.
- Multiple users can collaborate in a workspace.
- Workspace roles determine permitted actions.
- Tasks belong to a workspace.
- Every workspace resource must enforce membership authorization.
- Users must not access another workspace's data without permission.

Keep global administrative permissions separate from workspace-specific roles.

## 3.3 Task Management

Implement complete CRUD functionality.

Task fields:

- id
- title
- description
- status
- priority
- dueDate
- subtasks (JSON)
- embedding (pgvector)
- workspaceId
- ownerId
- createdAt
- updatedAt

Status enum:

- TODO
- IN_PROGRESS
- DONE

Priority enum:

- LOW
- MEDIUM
- HIGH

Features:

- Create tasks.
- View tasks.
- Update tasks.
- Delete tasks.
- Filter by status.
- Filter by priority.
- Search tasks.
- Sort by due date.
- Display overdue tasks.
- Manage subtasks.
- Drag-and-drop status changes.

## 3.4 Immutable Task Activity History

Create `TaskActivity`.

Fields:

- id
- taskId
- userId
- action
- fromStatus
- toStatus
- createdAt

Requirements:

- Record task creation.
- Record updates where appropriate.
- Record deletion.
- Record every status transition.
- Preserve the user responsible for each action.
- Store timestamps.
- Never expose ordinary update/delete functionality for historical records.

Use database transactions to ensure task mutations and activity records remain consistent.

# 4. REAL-TIME COLLABORATION

Technology: Socket.io.

Implement authenticated Socket.io connections.

Use workspace-scoped rooms.

Events:

- task:created
- task:updated
- task:deleted
- task:statusChanged
- user:joined
- user:left
- presence:update
- ai:trace

Requirements:

- Multiple users see task updates without refreshing.
- Only authorized workspace members can join workspace rooms.
- Validate event authorization on the server.
- Track active users.
- Broadcast updates only after successful database commits.
- Avoid leaking information across workspace rooms.

**CRITICAL TRANSACTION RULE:**

When changing a task's status:

1. Authenticate the user.
2. Verify workspace membership and permissions.
3. Validate the requested change.
4. Execute the task update and TaskActivity insertion inside a Prisma transaction.
5. Commit successfully.
6. Broadcast the Socket.io event after the transaction succeeds.

Never broadcast an event before the database transaction commits.

Apply the same principle to other transactional task mutations.

# 5. AI SMART CAPTURE AND TASK DECOMPOSITION

Implement an AI-powered natural-language task input interface.

Example input:

"Finish OS lab report and review PRs by Friday high priority."

Expected structured output:

- Title: Finish OS lab report and review PRs.
- Priority: HIGH.
- Due date: Correctly resolved Friday date.
- Status: TODO.
- Subtasks:
  - Complete OS lab report.
  - Review pending pull requests.

Use structured JSON responses.

Validate all AI output using Zod before accepting it.

AI-generated tasks must be reviewed by the user before permanent creation.

Support:

- Natural-language parsing.
- Priority detection.
- Due-date extraction.
- Task decomposition.
- Structured subtasks.
- Context-aware task creation.

Handle ambiguous dates safely. Do not silently invent due dates.

# 6. AI MODEL ROUTING AND FALLBACK

Use only these approved model families from the project specification:

- `gemini-3.5-flash-lite`
- `gemini-4-hydrogen`
- `gemini-3.8-flash`
- `gemini-embedding-2`

Do not use deprecated Gemini 2.5 models.

Intended routing:

### Fast operations
Use `gemini-3.5-flash-lite` for:
- Simple task parsing.
- Priority classification.
- Basic extraction.

### Complex operations
Use `gemini-4-hydrogen` or `gemini-3.8-flash` for:
- Multi-step task decomposition.
- Complex task interpretation.
- LLM-as-a-Judge evaluation.

### Embeddings
Use `gemini-embedding-2` for semantic embeddings.

IMPORTANT:

Verify exact model identifiers, API availability, supported output formats, embedding dimensions, and model lifecycle against Google's official documentation before implementation.

Do not assume the specification's model identifiers are valid API identifiers.

## 6.1 Circuit Breaker and Fallback

Implement resilient AI execution.

Requirements:

- Primary model execution.
- Configurable request timeout.
- Controlled retry policy.
- Circuit breaker.
- Automatic fallback.
- Deterministic parser fallback where appropriate.
- Structured error handling.
- Logging of fallback events.

If the primary model fails or times out:

1. Record the failure.
2. Trigger the configured fallback model or deterministic parser.
3. Validate fallback output.
4. Record `FALLBACK_TRIGGERED`.
5. Continue normal application operations.

AI failures must never take down the core task application.

# 7. LIVE LLMOPS AND OBSERVABILITY

Integrate Langfuse v4 using the specified `@langfuse/client` JavaScript/TypeScript SDK v6.

Persist structured trace summaries in PostgreSQL.

Create `AITraceLog`.

Fields:

- id
- userId
- promptVersion
- modelUsed
- latencyMs
- totalTokens
- confidenceScore
- fallbackUsed
- createdAt

Additional metadata can include:

- workspaceId
- operationType
- traceId
- evaluation status
- error category

Track:

- AI request execution.
- Selected model.
- Prompt version.
- Latency.
- Token usage.
- Fallback events.
- Similarity scores.
- LLM-as-a-Judge confidence scores.
- Errors and execution status.

Stream telemetry through Socket.io using:

`ai:trace`

Build a collapsible Live AI Ops drawer.

Display:

- Model Used.
- Prompt Version.
- Latency (ms).
- Token Count.
- Similarity Score.
- Judge Confidence Score.
- Fallback Triggered.
- Execution Status.

Protect sensitive prompts, credentials, and personal information from being exposed in telemetry.

## 7.1 Observability Failure Handling

Langfuse must be independent of core application functionality.

If Langfuse is unavailable:

- Do not interrupt task creation.
- Do not interrupt AI execution.
- Continue application operations.
- Persist available local telemetry when possible.
- Log observability failures separately.

# 8. PROMPT VERSIONING AND MODEL SANDBOX

Create:

`/server/prompts/`

Files:

- `v1_smart_capture.txt`
- `v2_detailed_breakdown.txt`
- `judge_eval.txt`

Implement a UI toggle:

- Prompt v1 — Concise.
- Prompt v2 — Detailed Subtasks.

Allow evaluators to compare available models and prompt versions.

Track:

- Latency.
- Token usage.
- Output quality.
- Subtask quality.
- Confidence scores.
- Fallback frequency.

Ensure model selection and prompt selection are validated server-side.

# 9. SEMANTIC DUPLICATE DETECTION

Use PostgreSQL with pgvector.

Generate embeddings for new tasks using `gemini-embedding-2`.

Store vectors using an appropriate PostgreSQL vector column.

Perform cosine similarity searches within the current workspace.

If similarity exceeds 85%:

- Display a duplicate warning.
- Show the similar existing task.
- Let the user decide whether to continue.
- Do not automatically reject the new task.

Requirements:

- Validate embedding dimensions.
- Use efficient vector queries.
- Ensure workspace isolation.
- Handle embedding-service failures gracefully.
- Never block ordinary task creation solely because embedding generation failed.

Use Prisma raw SQL where necessary for vector insertion and similarity queries.

Do not assume Prisma directly supports every pgvector operation.

# 10. FRONTEND REQUIREMENTS

Technology:

- Next.js App Router.
- TypeScript.
- Tailwind CSS.
- shadcn/ui.
- cmdk.
- socket.io-client.
- TanStack Query where useful.

Build a modern, premium, professional SaaS workspace.

## 10.1 Desktop Experience

Implement a three-column Kanban board:

- To Do.
- In Progress.
- Done.

Use `@dnd-kit` for drag-and-drop interactions.

Include:

- Task cards.
- Priority indicators.
- Due-date indicators.
- Subtask progress.
- Workspace switching.
- User presence.
- Search and filters.

## 10.2 Mobile Experience

Implement a mobile-first responsive layout.

On smaller screens:

- Replace the three-column board with tabbed task lists.
- Keep task creation accessible.
- Ensure readable task cards.
- Support responsive dialogs and drawers.
- Avoid horizontal overflow.
- Maintain accessible touch targets.

## 10.3 Command Palette

Use `cmdk`.

Support:

- Ctrl+K.
- Cmd+K.
- Quick task creation.
- Smart Capture.
- Search.
- Navigation.
- Common task actions.

Ensure keyboard shortcuts do not interfere with normal text input.

## 10.4 Live AI Ops Drawer

Create a collapsible drawer for AI telemetry.

It should receive real-time `ai:trace` events and display the latest execution information.

Include useful loading, empty, disconnected and error states.

# 11. DATABASE ARCHITECTURE

Core Prisma models:

- User
- Workspace
- WorkspaceMember
- WorkspaceInvite (optional)
- Task
- TaskActivity
- AITraceLog

Maintain proper relationships, constraints and indexes.

Task must include:

`embedding Unsupported("vector(768)")`

This dimension is provisional. Verify the actual supported embedding dimensions from the selected Google embedding model before finalizing the database schema.

Use a PostgreSQL pgvector extension.

Provide Docker Compose configuration for local PostgreSQL with pgvector.

Support Neon PostgreSQL for deployment.

Ensure Prisma migrations and database initialization work consistently.

Use appropriate indexes for:

- Email.
- Workspace membership.
- Workspace task retrieval.
- Task status.
- Task priority.
- Due date.
- Activity history.
- AI trace retrieval.

# 12. EXACT MONOREPO STRUCTURE

```text
THIRANEX/
│
├── client/
│   ├── src/
│   │   ├── app/
│   │   ├── components/
│   │   ├── features/
│   │   │   ├── auth/
│   │   │   ├── workspaces/
│   │   │   ├── tasks/
│   │   │   ├── smart-capture/
│   │   │   └── ai-ops/
│   │   ├── hooks/
│   │   ├── lib/
│   │   └── types/
│   └── ...
│
├── server/
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── workspaces/
│   │   │   ├── tasks/
│   │   │   ├── activity/
│   │   │   ├── ai/
│   │   │   └── telemetry/
│   │   ├── sockets/
│   │   ├── utils/
│   │   └── server.ts
│   │
│   ├── prisma/
│   │   └── schema.prisma
│   │
│   ├── prompts/
│   │   ├── v1_smart_capture.txt
│   │   ├── v2_detailed_breakdown.txt
│   │   └── judge_eval.txt
│   │
│   └── ...
│
├── .github/
│   └── workflows/
│       └── prompt-eval.yml
│
├── docker-compose.yml
├── .gitignore
├── README.md
└── .env.example
```

Adapt the structure when technically necessary, but preserve clear module boundaries.

# 13. STRICT ENGINEERING AND SECURITY RULES

1. Never hardcode API keys, database passwords or JWT secrets.
2. Never trust client-supplied user IDs.
3. Validate Express request bodies with Zod.
4. Apply authentication and authorization to every protected route.
5. Enforce workspace isolation.
6. Use Prisma transactions for related database writes.
7. Emit Socket.io events only after successful commits.
8. Handle external service failures independently.
9. Keep application logic separate from infrastructure integrations.
10. Avoid unnecessary dependencies.
11. Avoid duplicate code and oversized files.
12. Never leave placeholder implementations presented as completed functionality.
13. Never claim a feature works without testing it.
14. Keep `.env.example` synchronized with actual configuration.
15. Protect sensitive information in logs and telemetry.

# 14. TESTING AND QUALITY ASSURANCE

Use:

- TypeScript compiler checks.
- Prisma validation.
- Prisma migration checks.
- Vitest.
- Supertest.
- API integration tests.
- Authentication tests.
- Workspace authorization tests.
- Socket.io tests.
- AI structured-output tests.
- Fallback tests.
- Duplicate-detection tests.

Important security scenarios:

- Unauthenticated user attempts task creation.
- User attempts to modify another user's task.
- User attempts to access another workspace.
- Unauthorized user attempts to join a Socket.io room.
- Invalid AI JSON response.
- Expired authentication.
- AI provider timeout.
- Langfuse outage.
- Database transaction failure.

# 15. CONTINUOUS INTEGRATION

Create:

`.github/workflows/prompt-eval.yml`

Implement automated prompt evaluation checks.

Requirements:

- Run on relevant pushes and pull requests.
- Validate sample prompt inputs.
- Validate structured output against Zod schemas.
- Test required task fields.
- Test priority and status enums.
- Test subtasks structure.
- Test invalid AI output rejection.
- Avoid depending on paid AI API calls for basic CI validation.

Keep deterministic prompt/schema tests separate from optional live model evaluations.

# 16. FIVE-MILESTONE EXECUTION PLAN

## MILESTONE 1 — INFRASTRUCTURE, DATABASE AND AUTHENTICATION

Target: November 24–25.

Tasks:

- Scaffold monorepo.
- Initialize Next.js frontend.
- Initialize Express TypeScript backend.
- Configure Docker Compose.
- Configure PostgreSQL and pgvector.
- Implement Prisma schema.
- Add User, Workspace and WorkspaceMember.
- Add Task, TaskActivity and AITraceLog.
- Implement authentication.
- Implement RBAC.
- Implement workspace authorization.
- Configure environment variables.
- Validate Prisma and TypeScript builds.

Acceptance criteria:

- Database connects successfully.
- Prisma schema validates.
- Migrations execute.
- Registration works.
- Login works.
- HTTP-only authentication cookies work.
- Protected endpoints work.
- Workspace isolation is verified.

## MILESTONE 2 — TASK CRUD, AUDIT TRAIL AND REAL-TIME COLLABORATION

Target: November 25–26.

Tasks:

- Task CRUD APIs.
- Workspace-scoped authorization.
- Task filtering and searching.
- TaskActivity logging.
- Prisma transactions.
- Socket.io authentication.
- Workspace rooms.
- Task event broadcasting.
- Active user presence.

Acceptance criteria:

- CRUD works.
- Unauthorized access is rejected.
- Task and activity changes are transactionally consistent.
- Multiple authorized clients receive updates.
- Events are emitted only after successful commits.

## MILESTONE 3 — AI SMART CAPTURE, PGVECTOR AND LLMOPS

Target: November 26–27.

Tasks:

- Gemini SDK integration.
- Structured task parsing.
- Prompt versioning.
- Task decomposition.
- Smart model routing.
- Circuit breaker and fallback.
- Gemini embeddings.
- Semantic duplicate detection.
- Langfuse integration.
- AITraceLog persistence.
- Socket.io telemetry streaming.
- Graceful external-service failure handling.

Acceptance criteria:

- Natural-language tasks parse correctly.
- Structured output passes Zod validation.
- Subtasks are generated.
- Fallback works.
- Duplicate detection operates within workspace boundaries.
- Telemetry is persisted and streamed.
- Core application remains functional during external service outages.

## MILESTONE 4 — RESPONSIVE FRONTEND AND AI OPS

Target: November 27–28.

Tasks:

- Authentication UI.
- Workspace dashboard.
- Kanban board.
- Drag-and-drop.
- Mobile tabbed task view.
- Task creation and editing dialogs.
- Search and filters.
- Cmd/Ctrl+K command palette.
- Smart Capture UI.
- Prompt/model sandbox.
- Live AI Ops drawer.
- Presence indicators.
- Responsive design and accessibility.

Acceptance criteria:

- Desktop and mobile interfaces work.
- Real-time synchronization works through the UI.
- Smart Capture works end-to-end.
- AI telemetry updates live.
- Prompt and model controls work.

## MILESTONE 5 — CI, DOCUMENTATION AND DEPLOYMENT

Target: November 28–29.

Tasks:

- Automated prompt validation workflow.
- Unit and integration tests.
- Security review.
- README documentation.
- Architecture diagrams.
- Environment documentation.
- Frontend deployment to Vercel.
- Backend deployment to Render.
- Database deployment to Neon.
- Production CORS and cookie configuration.
- End-to-end testing.

Acceptance criteria:

- Production frontend works.
- Production backend works.
- Database connectivity works.
- Authentication works in production.
- Real-time events work in production.
- Core AI functionality works.
- No critical security or deployment errors remain.

November 30 is reserved for final verification and critical fixes.

# 17. DEVELOPMENT EXECUTION PROTOCOL

This section is mandatory.

Work milestone by milestone.

For every implementation slice:

1. Inspect the existing project structure before modifying anything.
2. Identify files that need to be created or changed.
3. Implement only the requested vertical slice.
4. Avoid unnecessary rewrites of working modules.
5. Inspect generated changes.
6. Review security-sensitive code.
7. Run `npx prisma validate` whenever Prisma schema or database configuration changes.
8. Run the relevant Prisma migration checks.
9. Run `npm run build` for the affected TypeScript applications.
10. Run relevant tests.
11. Report actual command results.
12. Fix critical errors before declaring the slice complete.

Do not mark a milestone complete merely because files were generated.

Maintain a development checklist and report:

- Completed work.
- Modified files.
- Commands executed.
- Test results.
- Known issues.
- Remaining tasks.
- Recommended next implementation slice.

Use Git commits at verified milestone boundaries.

Do not expose secrets in terminal output, screenshots, logs or commits.

# 18. VISUAL AND PRODUCT IDENTITY

Product name: Flowzen (formerly THIRANEX).

Positioning:

**Flowzen — an AI-powered collaborative task-management workspace. Work together. Move forward.**

The interface should feel like a polished professional SaaS product rather than a generic student dashboard.

Prioritize:

- Clear visual hierarchy.
- Premium typography.
- Consistent spacing.
- Subtle animations.
- Responsive layouts.
- Accessible interactions.
- Useful empty states.
- Meaningful loading and error states.
- Professional dashboard presentation.

Avoid excessive gradients, unnecessary animations and decorative elements that reduce usability.

# 19. FINAL PORTFOLIO OBJECTIVE

The final demonstration should showcase:

1. Secure authentication.
2. Two or more users collaborating in a workspace.
3. Real-time task synchronization.
4. Kanban task management.
5. Natural-language AI Smart Capture.
6. Automatic task decomposition.
7. Semantic duplicate warnings.
8. Model and prompt comparison.
9. Live LLMOps telemetry.
10. Automatic fallback when an AI service fails.

The README must include:

- Project overview.
- Architecture diagram.
- Technology stack.
- Folder structure.
- Database design.
- API documentation.
- Environment setup.
- Local installation instructions.
- Testing instructions.
- Deployment details.
- Security considerations.
- Screenshots or demonstration link.

# 20. FINAL INSTRUCTION

Treat this specification as the authoritative development blueprint for Flowzen.

Do not reduce the project to a basic task CRUD application.

Aim to complete every differentiating feature by the deadline, provided it can be implemented and tested properly.

Prioritize working software, security, architectural correctness and maintainability over superficial feature completion.

When time becomes constrained, prioritize in this order:

1. Secure and functional core application.
2. Workspace collaboration and real-time functionality.
3. AI Smart Capture and reliable fallback.
4. LLMOps and semantic search.
5. Advanced evaluation and polish.

**Start with Milestone 1 only.**

Do not begin Milestone 2 until Milestone 1 has been implemented, tested, reviewed and verified.

Build Flowzen as a real, reusable software engineering foundation—not just an internship submission.