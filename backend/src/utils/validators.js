import { AppError } from "./errors.js";

export const VALID_DECISION_STATUSES = [
  "PENDING_APPROVAL",
  "REJECTED",
  "HANDOFF_IN_PROGRESS",
  "HANDOFF_ACCEPTED",
  "HANDOFF_FAILED",
];

export const VALID_MOCK_MODES = ["accept", "fail", "timeout"];

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function validateCreateDecision(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AppError(400, "VALIDATION_ERROR", "Request body must be a JSON object");
  }

  const errors = [];

  if (!isNonEmptyString(body.customer_ref)) {
    errors.push({ field: "customer_ref", message: "must be a non-empty string" });
  } else if (body.customer_ref.trim().length > 100) {
    errors.push({ field: "customer_ref", message: "must be at most 100 characters" });
  }

  if (!isNonEmptyString(body.decision)) {
    errors.push({ field: "decision", message: "must be a non-empty string" });
  } else if (body.decision.trim().length > 100) {
    errors.push({ field: "decision", message: "must be at most 100 characters" });
  }

  if (!Array.isArray(body.reason_codes) || body.reason_codes.length === 0) {
    errors.push({ field: "reason_codes", message: "must be a non-empty array of strings" });
  } else if (body.reason_codes.some((code) => !isNonEmptyString(code))) {
    errors.push({ field: "reason_codes", message: "every entry must be a non-empty string" });
  } else if (body.reason_codes.length > 20) {
    errors.push({ field: "reason_codes", message: "cannot contain more than 20 entries" });
  }

  if (!isNonEmptyString(body.recommended_action)) {
    errors.push({ field: "recommended_action", message: "must be a non-empty string" });
  } else if (body.recommended_action.trim().length > 150) {
    errors.push({ field: "recommended_action", message: "must be at most 150 characters" });
  }

  if (body.approval_required !== undefined && typeof body.approval_required !== "boolean") {
    errors.push({ field: "approval_required", message: "must be a boolean" });
  }

  if (errors.length > 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid decision payload", errors);
  }

  return {
    customerRef: body.customer_ref.trim(),
    decision: body.decision.trim(),
    reasonCodes: body.reason_codes.map((code) => code.trim()),
    recommendedAction: body.recommended_action.trim(),
    approvalRequired: body.approval_required ?? true,
  };
}

export function validateDecisionId(rawId) {
  if (!isNonEmptyString(rawId) || rawId.trim().length > 100) {
    throw new AppError(400, "INVALID_DECISION_ID", "decision_id must be a non-empty string");
  }
  return rawId.trim();
}

export function validateIdempotencyKeyHeader(rawHeader) {
  if (rawHeader === undefined || rawHeader === null || rawHeader === "") {
    return null;
  }
  if (typeof rawHeader !== "string" || rawHeader.trim().length === 0 || rawHeader.trim().length > 128) {
    throw new AppError(
      400,
      "INVALID_IDEMPOTENCY_KEY",
      "Idempotency-Key header must be a non-empty string up to 128 characters"
    );
  }
  return rawHeader.trim();
}

export function validateListQuery(query = {}) {
  const errors = [];
  let status = null;
  let customerRef = null;
  let limit = 50;
  let offset = 0;

  if (query.status !== undefined && query.status !== "") {
    if (!VALID_DECISION_STATUSES.includes(query.status)) {
      errors.push({
        field: "status",
        message: `must be one of: ${VALID_DECISION_STATUSES.join(", ")}`,
      });
    } else {
      status = query.status;
    }
  }

  if (query.customer_ref !== undefined && query.customer_ref !== "") {
    if (!isNonEmptyString(query.customer_ref)) {
      errors.push({ field: "customer_ref", message: "must be a non-empty string" });
    } else {
      customerRef = query.customer_ref.trim();
    }
  }

  if (query.limit !== undefined && query.limit !== "") {
    const parsed = Number.parseInt(query.limit, 10);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      errors.push({ field: "limit", message: "must be an integer between 1 and 100" });
    } else {
      limit = parsed;
    }
  }

  if (query.offset !== undefined && query.offset !== "") {
    const parsed = Number.parseInt(query.offset, 10);
    if (!Number.isInteger(parsed) || parsed < 0) {
      errors.push({ field: "offset", message: "must be an integer >= 0" });
    } else {
      offset = parsed;
    }
  }

  if (errors.length > 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid query parameters", errors);
  }

  return { status, customerRef, limit, offset };
}

export function validateMockConfigPatch(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AppError(400, "VALIDATION_ERROR", "Request body must be a JSON object");
  }

  const errors = [];
  const update = {};

  if (body.mode !== undefined) {
    if (typeof body.mode !== "string" || !VALID_MOCK_MODES.includes(body.mode)) {
      errors.push({
        field: "mode",
        message: `must be one of: ${VALID_MOCK_MODES.join(", ")}`,
      });
    } else {
      update.mode = body.mode;
    }
  }

  if (body.timeout_delay_ms !== undefined) {
    const parsed = Number(body.timeout_delay_ms);
    if (!Number.isInteger(parsed) || parsed < 100 || parsed > 30000) {
      errors.push({
        field: "timeout_delay_ms",
        message: "must be an integer between 100 and 30000",
      });
    } else {
      update.timeoutDelayMs = parsed;
    }
  }

  if (Object.keys(update).length === 0 && errors.length === 0) {
    errors.push({ field: "body", message: "provide at least one of: mode, timeout_delay_ms" });
  }

  if (errors.length > 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid mock webhook configuration", errors);
  }

  return update;
}
