# VYNQE — Decision Handoff Service

**Live Demo (Frontend):** https://decisionhandle.netlify.app/  
**Backend Health Check:** https://decision-handle.vercel.app/health

End-to-end Decision Handoff service that accepts customer recommendations, persists them in PostgreSQL, presents them for human approval or rejection in a minimal React/Redux UI, and hands off approved actions to a configurable mock n8n webhook over HTTP.

---

## Tech Stack & Rationale

- **Frontend:** React + Vite + **Redux Toolkit** (plain `.jsx`, CSS variables) — lightweight, fast dev server, predictable async state management for approvals and retries.
- **Backend:** Node.js + **Express 5** (plain JS, ESM) — simple, readable, zero build overhead; Express 5 automatically forwards async route errors to centralized `errorHandler`, and plain JS validators in `backend/src/utils/validators.js` keep dependencies minimal.
- **Database:** **PostgreSQL** via **Prisma ORM (v6)** — strong constraints, versioned SQL migrations (`backend/prisma/migrations/`), and transactional safety.
- **Mock n8n Webhook:** Hosted in the same Express backend at `POST /api/mock-n8n/webhook`, invoked over **real HTTP** using `WEBHOOK_URL` from `.env` (never hardcoded, never called as an in-process function).
- **Tests:** **Vitest** + **Supertest** covering validation, creation, approval, rejection, webhook failure, retry, timeout ambiguity, sequential duplicate approval, and concurrent approval races.

---

## Database Schema (Lean 3-Table Design)

![VYNQE Decision Handoff — Data Design](docs/data-design.jpg)

1. **`decisions`** — Core recommendation record (`decision_id` PK, `customer_ref`, `decision`, `reason_codes`, `recommended_action`, `approval_required`, `contract_version`, `status`, nullable unique `action_id` / `tracking_id` / `idempotency_key`, timestamps `created_at`, `updated_at`, `reviewed_at`).
2. **`handoff_attempts`** — Sender-side history of every webhook call (`decision_id` FK, `attempt_number` unique per decision, `http_status`, `response_body`, `outcome`, `error_message`, `started_at`, `completed_at`). Pending/rejected decisions do not create rows here.
3. **`mock_webhook_receipts`** — Tiny 3-column table (`idempotency_key` PK, `workflow_execution_id` unique, `received_at`) representing the mock n8n receiver's own deduplication store so receiver-side idempotency survives server restarts.

### Status Lifecycle

```text
POST /api/decisions ──► PENDING_APPROVAL
                          ├── POST /reject ──► REJECTED (terminal, no webhook called)
                          └── POST /approve ─► HANDOFF_IN_PROGRESS (atomic DB lock)
                                                 ├── 2xx ──► HANDOFF_ACCEPTED (delivery still unconfirmed)
                                                 └── error/timeout ─► HANDOFF_FAILED
                                                                        └── POST /retry-handoff (reuses action_id, tracking_id, idempotency_key)
```

> **Important:** `HANDOFF_ACCEPTED` means **only** that the workflow webhook accepted the request. This service never claims that downstream message delivery (`sent`/`delivered`) occurred.

---

## Idempotency & Error Handling

1. **No DB transaction held during HTTP calls:**
   - *Transaction 1:* Atomically transitions `PENDING_APPROVAL → HANDOFF_IN_PROGRESS`, generates `action_id`, `tracking_id`, and `idempotency_key` (`Idempotency-Key` header or `handoff:${decision_id}`), and inserts `handoff_attempts` #1 (`IN_PROGRESS`).
   - *HTTP call (outside transaction):* `fetch(WEBHOOK_URL)` with `AbortController` timeout (`WEBHOOK_TIMEOUT_MS`), sending `Idempotency-Key`.
   - *Transaction 2:* Updates the attempt (`http_status`, `response_body`, `outcome`, `error_message`, `completed_at`) and transitions the decision to `HANDOFF_ACCEPTED` or `HANDOFF_FAILED`.
2. **Duplicate & concurrent approval safety:**
   - Repeated `POST /approve` after `HANDOFF_ACCEPTED` returns `200 OK` with `idempotent_replay: true` and the original `action_id`/`tracking_id` without calling the webhook again.
   - Simultaneous `POST /approve` requests race on the conditional `updateMany` + unique DB constraints (`action_id`, `tracking_id`, `idempotency_key`): exactly one wins; the other receives `409 Conflict`.
   - Repeated `POST /approve` after `HANDOFF_FAILED` returns `409 Conflict` (`HANDOFF_PREVIOUSLY_FAILED`) so retries go explicitly through `POST /retry-handoff`, reusing the same `action_id`, `tracking_id`, and `idempotency_key`.
3. **Timeout ambiguity:**
   - In `timeout` mode, the mock webhook persists its receipt **before** sleeping past `WEBHOOK_TIMEOUT_MS`, reproducing a real timeout after receiver acceptance. The sender marks the attempt `TIMEOUT` with an uncertainty note; retrying with the same `idempotency_key` hits the receiver's unique constraint and returns `202` with `duplicate: true` and the original `workflow_execution_id`.
4. **Centralized error handling & stateless simulation:**
   - Express 5 routes throw `AppError` directly into `errorHandler.js`, which maps validation/malformed JSON (`400`), missing records (`404`), conflicts (`409`), webhook failure/timeout (`502`/`504`), and Prisma DB connectivity/pool errors (`503 DATABASE_UNAVAILABLE`).
   - `GET /health` is mounted at root, `GET /api/decisions` returns the latest 1000 decisions, and the UI sends `X-Mock-Webhook-Mode` (`accept` / `fail` / `timeout`, default `accept`) as a stateless demo header so serverless deployments (Vercel) need no shared config state.

---

## Setup & Run

### 1. Backend
```bash
cd backend
npm install
cp .env.example .env   # then set DATABASE_URL, WEBHOOK_URL, etc.
npm run prisma:generate
npm run prisma:migrate
npm run seed           # optional: inserts C1001 & C1002 sample decisions
npm run dev            # starts http://localhost:4000
```

> **Note:** On managed PostgreSQL tiers with a 20-connection limit (such as Aiven), include `connection_limit=5&pool_timeout=20` in `DATABASE_URL`. Never commit `.env`.

### 2. Frontend
```bash
cd frontend
npm install
cp .env.example .env   # VITE_API_BASE_URL=http://localhost:4000/api
npm run dev            # starts http://localhost:5173
```

### 3. Automated Tests
```bash
cd backend
npm test
```
Tests run against the configured PostgreSQL database and automatically delete only the synthetic `TEST_` rows and receipts they create.

---

## Deliverables & Docs

- **Data Design & ER Diagram:** [docs/data-design.md](docs/data-design.md)
- **API Examples:** [docs/api-examples.md](docs/api-examples.md)
- **Postman Collection:** [docs/vynqe-decision-handoff.postman_collection.json](docs/vynqe-decision-handoff.postman_collection.json)
- **Prisma Schema & Migrations:** `backend/prisma/schema.prisma` and `backend/prisma/migrations/`
- **Tests:** `backend/tests/decision.api.test.js`

---

## Demo Walkthrough

1. Open `http://localhost:5173` — view seeded `C1001` / `C1002` decisions or click **+ New Decision**.
2. **Approve success:** Keep Mock Webhook on **Accept (202)** → click **Approve & Handoff** → status becomes `HANDOFF_ACCEPTED`, `action_id` and `tracking_id` appear, and attempt `#1` records HTTP `202`.
3. **Duplicate approval:** Click **Test Duplicate Approve** → returns `200` idempotent replay; attempts count stays `1`.
4. **Reject:** Select another pending decision → click **Reject** → status becomes `REJECTED`, attempts stay `0`.
5. **Failure & retry:** Create a decision → switch Mock Webhook to **Fail (500)** → click **Approve & Handoff** → `HANDOFF_FAILED` (attempt #1 shows HTTP `500`). Switch back to **Accept (202)** → click **Retry Handoff** → `HANDOFF_ACCEPTED` on attempt #2 reusing the exact same `action_id` and `tracking_id`.
6. **Timeout:** Create a decision → switch Mock Webhook to **Timeout (delay)** → **Approve & Handoff** → `HANDOFF_FAILED` with `TIMEOUT` outcome. Switch to **Accept (202)** → **Retry Handoff** → attempt #2 shows `duplicate: true` from receiver deduplication.

---

## Assumptions & Scope Boundaries

- `approval_required: false` is persisted as metadata; decisions still start in `PENDING_APPROVAL` for explicit human review in this MVP.
- Authentication/RBAC, multi-tenancy, M1/M2/M3, real n8n credentials, CRM, and CPaaS delivery are intentionally out of scope.
- `rejection_reason` and a separate `audit_events` table were intentionally omitted to keep the schema lean while still preserving full handoff attempt history and decision timestamps.

---

## Review Questions

### 8. What if the webhook times out after the workflow received the request?
The sender cannot know whether the request succeeded or was lost, so it **must not** mark the action as accepted or blindly generate a new `action_id`. It records `outcome = TIMEOUT` with an uncertainty note and transitions the decision to `HANDOFF_FAILED`, preserving the original `action_id`, `tracking_id`, and `idempotency_key`. On retry (or reconciliation query), the receiver deduplicates using the same `idempotency_key` and returns the original `workflow_execution_id` instead of executing the action twice.

### 9. How do you prevent duplicate actions?
Using defense-in-depth across three layers:
1. **Atomic DB state transition:** `UPDATE ... WHERE status = 'PENDING_APPROVAL'` inside a transaction before the HTTP call ensures only one concurrent request can claim the decision.
2. **Unique constraints:** `action_id`, `tracking_id`, and `idempotency_key` are unique in PostgreSQL.
3. **Downstream idempotency key:** Every call (including retries) carries the same `Idempotency-Key`, which the webhook receiver persists in its own store (`mock_webhook_receipts` here; n8n/workflow DB in production).

### 10. How would you secure this in a multi-tenant deployment?
- Add `tenant_id` to every table, enforce tenant scoping in all queries (and PostgreSQL Row-Level Security), and make unique constraints tenant-scoped where appropriate.
- Authenticate callers with JWT and enforce RBAC (who can create vs. approve/reject vs. configure webhooks).
- Store per-tenant webhook URLs and secrets in a secrets manager (never plaintext env vars or client payloads) ,store secrets in a dedicated vault like AWS Secrets Manager, validate outbound URLs against SSRF(Server-Side Request Forgery) allowlists, and sign webhook payloads with HMAC (`X-Signature` + timestamp + replay window) over HTTPS.
- Add rate limiting, strict audit logging.

### 11. Which system is authoritative for sent/delivered status?
The **Messaging provider** (e.g. WhatsApp/SMS/email gateway) is authoritative for downstream `sent` / `delivered` / `failed` statuses via delivery callbacks/receipts. The Decision Handoff service is authoritative only for **approval and handoff state** (`PENDING_APPROVAL`, `REJECTED`, `HANDOFF_ACCEPTED`, `HANDOFF_FAILED`), and the workflow engine (n8n) is authoritative for workflow execution state — neither should claim message delivery until confirmed by the delivery provider.
