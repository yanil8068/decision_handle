# Data Design & API Contracts — VYNQE Decision Handoff Service

This document captures the relational schema, constraints, state model, and API contracts for the Decision Handoff service (PostgreSQL via Prisma ORM v6).

Source of truth:
- Prisma schema: [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma)
- SQL migration: [`backend/prisma/migrations/20261219121933_init/migration.sql`](../backend/prisma/migrations/20261219121933_init/migration.sql)

---

## 1. Entity-Relationship Diagram

![VYNQE Decision Handoff — Data Design](./data-design.jpg)

```mermaid
erDiagram
  decisions ||--o{ handoff_attempts : "has attempts (1:N, cascade delete)"

  decisions {
    TEXT decision_id PK "DEC_<hex>"
    TEXT customer_ref "indexed"
    TEXT decision "e.g. nudge"
    TEXT_ARRAY reason_codes "non-empty string list"
    TEXT recommended_action "e.g. SEND_REACTIVATION_MESSAGE"
    BOOLEAN approval_required "default true"
    TEXT contract_version "default 1.0"
    DecisionStatus status "default PENDING_APPROVAL"
    TEXT action_id UK "nullable, ACT_<hex>"
    TEXT tracking_id UK "nullable, TRK_<hex>"
    TEXT idempotency_key UK "nullable"
    TIMESTAMPTZ created_at
    TIMESTAMPTZ updated_at
    TIMESTAMPTZ reviewed_at "nullable"
  }

  handoff_attempts {
    BIGSERIAL id PK
    TEXT decision_id FK "-> decisions.decision_id"
    INT attempt_number "unique with decision_id"
    INT http_status "nullable"
    JSONB response_body "nullable"
    AttemptOutcome outcome "IN_PROGRESS | ACCEPTED | FAILED | TIMEOUT"
    TEXT error_message "nullable"
    TIMESTAMPTZ started_at
    TIMESTAMPTZ completed_at "nullable"
  }

  mock_webhook_receipts {
    TEXT idempotency_key PK
    TEXT workflow_execution_id UK "WFE_<hex>"
    TIMESTAMPTZ received_at
  }
```

> **Note:** `mock_webhook_receipts` has no foreign key to `decisions` by design — it models the **external n8n workflow engine's own deduplication store** (co-located in the same DB only because the mock webhook runs inside this backend).

---

## 2. Enums

### `DecisionStatus`
| Value | Meaning |
|---|---|
| `PENDING_APPROVAL` | Decision received and persisted; waiting for human review. |
| `REJECTED` | Reviewer rejected it; terminal state (webhook never called). |
| `HANDOFF_IN_PROGRESS` | Temporary atomic lock set right before calling the webhook. |
| `HANDOFF_ACCEPTED` | Webhook returned 2xx. Confirms **workflow acceptance only**, not delivery. |
| `HANDOFF_FAILED` | Webhook returned non-2xx, errored, or timed out. Eligible for explicit retry. |

### `AttemptOutcome`
| Value | Meaning |
|---|---|
| `IN_PROGRESS` | HTTP request started; awaiting webhook response. |
| `ACCEPTED` | Webhook responded with HTTP 2xx. |
| `FAILED` | Webhook responded with non-2xx or network error occurred. |
| `TIMEOUT` | Request exceeded `WEBHOOK_TIMEOUT_MS`; downstream outcome uncertain. |

---

## 3. Tables & Column Details

### `decisions`
Stores each incoming recommendation, its current approval/handoff state, and the unique handoff IDs generated on approval.

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `decision_id` | `TEXT` | `PRIMARY KEY` | Server-generated public identifier (`DEC_<hex>`). |
| `customer_ref` | `TEXT` | `NOT NULL`, indexed | External customer identifier (e.g. `C1001`). |
| `decision` | `TEXT` | `NOT NULL` | Decision label (e.g. `nudge`). |
| `reason_codes` | `TEXT[]` | `NOT NULL` | Non-empty array explaining why the decision was made. |
| `recommended_action` | `TEXT` | `NOT NULL` | Action to trigger if approved. |
| `approval_required` | `BOOLEAN` | `NOT NULL DEFAULT true` | Stored from input contract (`PENDING_APPROVAL` enforced in this MVP). |
| `contract_version` | `TEXT` | `NOT NULL DEFAULT '1.0'` | Schema/contract version returned on API responses. |
| `status` | `DecisionStatus` | `NOT NULL DEFAULT 'PENDING_APPROVAL'` | Current lifecycle state. |
| `action_id` | `TEXT` | `UNIQUE`, nullable | Generated once on approval (`ACT_<hex>`); reused on retries. |
| `tracking_id` | `TEXT` | `UNIQUE`, nullable | Correlation ID (`TRK_<hex>`) passed to downstream workflow; reused on retries. |
| `idempotency_key` | `TEXT` | `UNIQUE`, nullable | `Idempotency-Key` header or `handoff:<decision_id>`; sent to webhook and reused on retries. |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | When the decision was persisted. |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Last modification timestamp (auto-managed by Prisma). |
| `reviewed_at` | `TIMESTAMPTZ` | nullable | When a reviewer approved or rejected the decision. |

### `handoff_attempts`
Append-only history of every outbound webhook call. Pending and rejected decisions never create rows here.

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Row identifier (serialized to JS `Number` in JSON). |
| `decision_id` | `TEXT` | `NOT NULL`, FK → `decisions` (`ON DELETE CASCADE`) | Parent decision. |
| `attempt_number` | `INT` | `NOT NULL`, `UNIQUE(decision_id, attempt_number)` | Sequential counter (`1`, `2`, `3`...). |
| `http_status` | `INT` | nullable | HTTP response code (`202`, `500`), or `null` on timeout/network failure. |
| `response_body` | `JSONB` | nullable | Raw webhook response payload (or `{ raw }` if non-JSON). |
| `outcome` | `AttemptOutcome` | `NOT NULL` | Result of this single HTTP attempt. |
| `error_message` | `TEXT` | nullable | Human-readable error or timeout uncertainty message. |
| `started_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | When the webhook call began. |
| `completed_at` | `TIMESTAMPTZ` | nullable | When the call finished (used to compute `duration_ms`). |

### `mock_webhook_receipts`
Simulates the mock n8n receiver's own persistent deduplication store (survives server restarts).

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `idempotency_key` | `TEXT` | `PRIMARY KEY` | Deduplication key received by the webhook. |
| `workflow_execution_id` | `TEXT` | `NOT NULL UNIQUE` | Simulated workflow run ID (`WFE_<hex>`), generated once per key. |
| `received_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Timestamp when the request was first accepted. |

---

## 4. Constraints & Indexes Rationale

- **Primary Keys:** Natural public ID (`decision_id`) avoids a redundant internal UUID column on `decisions`; `idempotency_key` is the natural PK on `mock_webhook_receipts`.
- **Unique Constraints (Idempotency guarantees):**
  - `decisions.action_id`, `decisions.tracking_id`, `decisions.idempotency_key` guarantee one action/tracking/key per decision even under concurrency.
  - `handoff_attempts(decision_id, attempt_number)` prevents duplicate attempt numbering.
  - `mock_webhook_receipts.idempotency_key` catches duplicate/retried webhook deliveries via `P2002`.
- **Query Indexes:**
  - `decisions(customer_ref)` — customer lookup.
  - `decisions(status, created_at DESC)` — fast status-based/latest-first queries.
  - `handoff_attempts(decision_id, attempt_number DESC)` — fast latest-attempt fetch.
- **Foreign Key Cascade:** Deleting a decision removes its `handoff_attempts` automatically (keeps DB clean during test cleanup).

---

## 5. State Transition Matrix

| Current Status | `POST /approve` | `POST /reject` | `POST /retry-handoff` |
|---|---|---|---|
| `PENDING_APPROVAL` | Atomic lock → `HANDOFF_IN_PROGRESS` → `HANDOFF_ACCEPTED` or `HANDOFF_FAILED` | → `REJECTED` (`200`) | `409 RETRY_NOT_ALLOWED` |
| `HANDOFF_IN_PROGRESS` | `409 INVALID_STATE_TRANSITION` | `409 INVALID_STATE_TRANSITION` | `409 RETRY_NOT_ALLOWED` |
| `HANDOFF_ACCEPTED` | `200` (`idempotent_replay: true`, **no webhook call**) | `409 INVALID_STATE_TRANSITION` | `409 RETRY_NOT_ALLOWED` |
| `HANDOFF_FAILED` | `409 HANDOFF_PREVIOUSLY_FAILED` | `409 INVALID_STATE_TRANSITION` | Atomic lock → `HANDOFF_IN_PROGRESS` (**reuses IDs**) → `HANDOFF_ACCEPTED` or `HANDOFF_FAILED` |
| `REJECTED` | `409 INVALID_STATE_TRANSITION` | `409 INVALID_STATE_TRANSITION` | `409 RETRY_NOT_ALLOWED` |

---

## 6. Key Design Decisions & Invariants

1. **Acceptance ≠ Delivery:** `HANDOFF_ACCEPTED` confirms only that the workflow webhook returned 2xx. Message `sent` / `delivered` status belongs exclusively to the downstream CPaaS/delivery provider.
2. **Two-phase persistence around HTTP:** Tx 1 reserves the row (`HANDOFF_IN_PROGRESS`) and persists generated IDs; the HTTP webhook call runs **outside** any DB transaction (protecting managed PostgreSQL connection limits); Tx 2 writes the final status and attempt result.
3. **Lean schema:** Intentionally excludes `audit_events` and `rejection_reason` to stay within the 4–6 hour scope while preserving full handoff attempt history and review timestamps.
4. **Error contract:** All errors share one JSON shape:
   ```json
   {
     "error": {
       "code": "VALIDATION_ERROR",
       "message": "Invalid decision payload",
       "details": [{ "field": "reason_codes", "message": "must be a non-empty array of strings" }]
     }
   }
   ```
