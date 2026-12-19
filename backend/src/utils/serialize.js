function getDeliveryInfo(status) {
  switch (status) {
    case "HANDOFF_ACCEPTED":
      return {
        delivery_status: "NOT_CONFIRMED_WORKFLOW_ACCEPTED_ONLY",
        delivery_note:
          "Workflow accepted the request; downstream message delivery (sent/delivered) is not confirmed by this service.",
      };
    case "HANDOFF_FAILED":
      return {
        delivery_status: "NOT_DELIVERED_HANDOFF_FAILED",
        delivery_note: "Workflow handoff failed. Check attempt details or retry the handoff.",
      };
    case "HANDOFF_IN_PROGRESS":
      return {
        delivery_status: "PENDING_WORKFLOW_RESPONSE",
        delivery_note: "Waiting for the workflow webhook response.",
      };
    case "REJECTED":
      return {
        delivery_status: "NOT_APPLICABLE_REJECTED",
        delivery_note: "Decision was rejected; no workflow handoff was triggered.",
      };
    default:
      return {
        delivery_status: "NOT_SENT_PENDING_APPROVAL",
        delivery_note: "Awaiting human approval before triggering workflow handoff.",
      };
  }
}

export function serializeAttempt(attempt) {
  const durationMs =
    attempt.completedAt && attempt.startedAt
      ? Math.max(0, attempt.completedAt.getTime() - attempt.startedAt.getTime())
      : null;

  return {
    id: Number(attempt.id),
    decision_id: attempt.decisionId,
    attempt_number: attempt.attemptNumber,
    http_status: attempt.httpStatus,
    response_body: attempt.responseBody,
    outcome: attempt.outcome,
    error_message: attempt.errorMessage,
    duration_ms: durationMs,
    started_at: attempt.startedAt.toISOString(),
    completed_at: attempt.completedAt ? attempt.completedAt.toISOString() : null,
  };
}

export function serializeDecision(decision, { includeAttempts = false } = {}) {
  const base = {
    decision_id: decision.decisionId,
    customer_ref: decision.customerRef,
    decision: decision.decision,
    reason_codes: decision.reasonCodes,
    recommended_action: decision.recommendedAction,
    approval_required: decision.approvalRequired,
    contract_version: decision.contractVersion,
    status: decision.status,
    action_id: decision.actionId,
    tracking_id: decision.trackingId,
    idempotency_key: decision.idempotencyKey,
    ...getDeliveryInfo(decision.status),
    created_at: decision.createdAt.toISOString(),
    updated_at: decision.updatedAt.toISOString(),
    reviewed_at: decision.reviewedAt ? decision.reviewedAt.toISOString() : null,
  };

  if (includeAttempts && Array.isArray(decision.handoffAttempts)) {
    base.handoff_attempts = decision.handoffAttempts.map(serializeAttempt);
  }

  return base;
}
