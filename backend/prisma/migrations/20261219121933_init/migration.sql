-- CreateEnum
CREATE TYPE "DecisionStatus" AS ENUM ('PENDING_APPROVAL', 'REJECTED', 'HANDOFF_IN_PROGRESS', 'HANDOFF_ACCEPTED', 'HANDOFF_FAILED');

-- CreateEnum
CREATE TYPE "AttemptOutcome" AS ENUM ('IN_PROGRESS', 'ACCEPTED', 'FAILED', 'TIMEOUT');

-- CreateTable
CREATE TABLE "decisions" (
    "decision_id" TEXT NOT NULL,
    "customer_ref" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "reason_codes" TEXT[],
    "recommended_action" TEXT NOT NULL,
    "approval_required" BOOLEAN NOT NULL DEFAULT true,
    "contract_version" TEXT NOT NULL DEFAULT '1.0',
    "status" "DecisionStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "action_id" TEXT,
    "tracking_id" TEXT,
    "idempotency_key" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "reviewed_at" TIMESTAMP(3),

    CONSTRAINT "decisions_pkey" PRIMARY KEY ("decision_id")
);

-- CreateTable
CREATE TABLE "handoff_attempts" (
    "id" BIGSERIAL NOT NULL,
    "decision_id" TEXT NOT NULL,
    "attempt_number" INTEGER NOT NULL,
    "http_status" INTEGER,
    "response_body" JSONB,
    "outcome" "AttemptOutcome" NOT NULL,
    "error_message" TEXT,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "handoff_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mock_webhook_receipts" (
    "idempotency_key" TEXT NOT NULL,
    "workflow_execution_id" TEXT NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mock_webhook_receipts_pkey" PRIMARY KEY ("idempotency_key")
);

-- CreateIndex
CREATE UNIQUE INDEX "decisions_action_id_key" ON "decisions"("action_id");

-- CreateIndex
CREATE UNIQUE INDEX "decisions_tracking_id_key" ON "decisions"("tracking_id");

-- CreateIndex
CREATE UNIQUE INDEX "decisions_idempotency_key_key" ON "decisions"("idempotency_key");

-- CreateIndex
CREATE INDEX "decisions_customer_ref_idx" ON "decisions"("customer_ref");

-- CreateIndex
CREATE INDEX "decisions_status_created_at_idx" ON "decisions"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "handoff_attempts_decision_id_attempt_number_idx" ON "handoff_attempts"("decision_id", "attempt_number" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "handoff_attempts_decision_id_attempt_number_key" ON "handoff_attempts"("decision_id", "attempt_number");

-- CreateIndex
CREATE UNIQUE INDEX "mock_webhook_receipts_workflow_execution_id_key" ON "mock_webhook_receipts"("workflow_execution_id");

-- AddForeignKey
ALTER TABLE "handoff_attempts" ADD CONSTRAINT "handoff_attempts_decision_id_fkey" FOREIGN KEY ("decision_id") REFERENCES "decisions"("decision_id") ON DELETE CASCADE ON UPDATE CASCADE;
