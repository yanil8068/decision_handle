import { prisma } from "../db/prisma.js";
import { AppError } from "../utils/errors.js";
import { generateActionId, generateDecisionId, generateTrackingId } from "../utils/ids.js";
import { sendDecisionWebhook } from "./webhook.service.js";

const CONTRACT_VERSION = "1.0";

function buildWebhookPayload(decision) {
  return {
    contract_version: decision.contractVersion,
    decision_id: decision.decisionId,
    action_id: decision.actionId,
    tracking_id: decision.trackingId,
    customer_ref: decision.customerRef,
    decision: decision.decision,
    reason_codes: decision.reasonCodes,
    recommended_action: decision.recommendedAction,
    approval_required: decision.approvalRequired,
    approved_at: decision.reviewedAt ? decision.reviewedAt.toISOString() : new Date().toISOString(),
  };
}

async function fetchDecisionWithAttempts(decisionId) {
  return prisma.decision.findUnique({
    where: { decisionId },
    include: {
      handoffAttempts: {
        orderBy: { attemptNumber: "desc" },
      },
    },
  });
}

async function completeHandoff(decisionId, attemptId, webhookResult) {
  const nextStatus = webhookResult.outcome === "ACCEPTED" ? "HANDOFF_ACCEPTED" : "HANDOFF_FAILED";

  await prisma.$transaction([
    prisma.handoffAttempt.update({
      where: { id: attemptId },
      data: {
        httpStatus: webhookResult.httpStatus,
        responseBody: webhookResult.responseBody,
        outcome: webhookResult.outcome,
        errorMessage: webhookResult.errorMessage,
        completedAt: new Date(),
      },
    }),
    prisma.decision.update({
      where: { decisionId },
      data: { status: nextStatus },
    }),
  ]);

  return fetchDecisionWithAttempts(decisionId);
}

export async function createDecision(input) {
  const decision = await prisma.decision.create({
    data: {
      decisionId: generateDecisionId(),
      customerRef: input.customerRef,
      decision: input.decision,
      reasonCodes: input.reasonCodes,
      recommendedAction: input.recommendedAction,
      approvalRequired: input.approvalRequired,
      contractVersion: CONTRACT_VERSION,
      status: "PENDING_APPROVAL",
    },
  });

  return decision;
}

export async function listDecisions({ status, customerRef, limit, offset }) {
  const where = {};
  if (status) where.status = status;
  if (customerRef) where.customerRef = customerRef;

  const [items, total] = await prisma.$transaction([
    prisma.decision.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
      include: {
        handoffAttempts: {
          orderBy: { attemptNumber: "desc" },
          take: 1,
        },
      },
    }),
    prisma.decision.count({ where }),
  ]);

  return { items, total, limit, offset };
}

export async function getDecisionById(decisionId) {
  const decision = await fetchDecisionWithAttempts(decisionId);
  if (!decision) {
    throw new AppError(404, "DECISION_NOT_FOUND", `Decision "${decisionId}" not found`);
  }
  return decision;
}

export async function rejectDecision(decisionId) {
  const updated = await prisma.decision.updateMany({
    where: {
      decisionId,
      status: "PENDING_APPROVAL",
    },
    data: {
      status: "REJECTED",
      reviewedAt: new Date(),
    },
  });

  if (updated.count === 0) {
    const existing = await prisma.decision.findUnique({ where: { decisionId } });
    if (!existing) {
      throw new AppError(404, "DECISION_NOT_FOUND", `Decision "${decisionId}" not found`);
    }
    throw new AppError(
      409,
      "INVALID_STATE_TRANSITION",
      `Cannot reject decision in status "${existing.status}"`
    );
  }

  return fetchDecisionWithAttempts(decisionId);
}

export async function approveDecision(decisionId, idempotencyKeyOverride = null, modeOverride = null) {
  const actionId = generateActionId();
  const trackingId = generateTrackingId();
  const idempotencyKey = idempotencyKeyOverride || `handoff:${decisionId}`;

  // Step 1 (Tx 1): Atomically claim the decision before making any outbound HTTP call.
  const txResult = await prisma.$transaction(async (tx) => {
    const claimed = await tx.decision.updateMany({
      where: {
        decisionId,
        status: "PENDING_APPROVAL",
      },
      data: {
        status: "HANDOFF_IN_PROGRESS",
        actionId,
        trackingId,
        idempotencyKey,
        reviewedAt: new Date(),
      },
    });

    if (claimed.count === 0) {
      return null;
    }

    const decision = await tx.decision.findUnique({ where: { decisionId } });
    const attempt = await tx.handoffAttempt.create({
      data: {
        decisionId,
        attemptNumber: 1,
        outcome: "IN_PROGRESS",
      },
    });

    return { decision, attempt };
  });

  if (!txResult) {
    const existing = await fetchDecisionWithAttempts(decisionId);
    if (!existing) {
      throw new AppError(404, "DECISION_NOT_FOUND", `Decision "${decisionId}" not found`);
    }

    // Repeated approval on an already-accepted decision returns the original result with no extra webhook call.
    if (existing.status === "HANDOFF_ACCEPTED") {
      return {
        decision: existing,
        idempotentReplay: true,
        httpStatus: 200,
      };
    }

    if (existing.status === "HANDOFF_FAILED") {
      throw new AppError(
        409,
        "HANDOFF_PREVIOUSLY_FAILED",
        "Decision was already approved and its handoff failed. Use POST /retry-handoff to retry safely with the same action_id and tracking_id."
      );
    }

    throw new AppError(
      409,
      "INVALID_STATE_TRANSITION",
      `Cannot approve decision in status "${existing.status}"`
    );
  }

  // Step 2 (outside DB transaction): Invoke the configurable mock webhook over HTTP.
  const webhookResult = await sendDecisionWebhook({
    payload: buildWebhookPayload(txResult.decision),
    idempotencyKey: txResult.decision.idempotencyKey,
    modeOverride,
  });

  // Step 3 (Tx 2): Persist webhook outcome and final status.
  const updatedDecision = await completeHandoff(decisionId, txResult.attempt.id, webhookResult);
  const httpStatus =
    webhookResult.outcome === "ACCEPTED" ? 200 : webhookResult.outcome === "TIMEOUT" ? 504 : 502;

  return {
    decision: updatedDecision,
    idempotentReplay: false,
    httpStatus,
  };
}

export async function retryHandoff(decisionId, modeOverride = null) {
  // Reuse the original action_id, tracking_id, and idempotency_key on retries.
  const txResult = await prisma.$transaction(async (tx) => {
    const claimed = await tx.decision.updateMany({
      where: {
        decisionId,
        status: "HANDOFF_FAILED",
      },
      data: {
        status: "HANDOFF_IN_PROGRESS",
      },
    });

    if (claimed.count === 0) {
      return null;
    }

    const decision = await tx.decision.findUnique({ where: { decisionId } });
    const latestAttempt = await tx.handoffAttempt.findFirst({
      where: { decisionId },
      orderBy: { attemptNumber: "desc" },
      select: { attemptNumber: true },
    });

    const nextAttemptNumber = (latestAttempt?.attemptNumber ?? 0) + 1;
    const attempt = await tx.handoffAttempt.create({
      data: {
        decisionId,
        attemptNumber: nextAttemptNumber,
        outcome: "IN_PROGRESS",
      },
    });

    return { decision, attempt };
  });

  if (!txResult) {
    const existing = await prisma.decision.findUnique({ where: { decisionId } });
    if (!existing) {
      throw new AppError(404, "DECISION_NOT_FOUND", `Decision "${decisionId}" not found`);
    }
    throw new AppError(
      409,
      "RETRY_NOT_ALLOWED",
      `Only decisions in status "HANDOFF_FAILED" can be retried (current status: "${existing.status}")`
    );
  }

  const webhookResult = await sendDecisionWebhook({
    payload: buildWebhookPayload(txResult.decision),
    idempotencyKey: txResult.decision.idempotencyKey,
    modeOverride,
  });

  const updatedDecision = await completeHandoff(decisionId, txResult.attempt.id, webhookResult);
  const httpStatus =
    webhookResult.outcome === "ACCEPTED" ? 200 : webhookResult.outcome === "TIMEOUT" ? 504 : 502;

  return {
    decision: updatedDecision,
    httpStatus,
  };
}
