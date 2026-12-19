import { Router } from "express";
import {
  approveDecision,
  createDecision,
  getDecisionById,
  listDecisions,
  rejectDecision,
  retryHandoff,
} from "../services/decision.service.js";
import { serializeDecision } from "../utils/serialize.js";
import {
  VALID_MOCK_MODES,
  validateCreateDecision,
  validateDecisionId,
  validateIdempotencyKeyHeader,
  validateListQuery,
} from "../utils/validators.js";

const router = Router();

function extractModeOverride(req) {
  const raw = req.get("X-Mock-Webhook-Mode");
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  return VALID_MOCK_MODES.includes(normalized) ? normalized : null;
}

router.post("/decisions", async (req, res, next) => {
  try {
    const input = validateCreateDecision(req.body);
    const decision = await createDecision(input);
    res.status(201).json(serializeDecision(decision));
  } catch (err) {
    next(err);
  }
});

router.get("/decisions", async (req, res, next) => {
  try {
    const filters = validateListQuery(req.query);
    const { items, total, limit, offset } = await listDecisions(filters);
    res.json({
      items: items.map((d) => serializeDecision(d, { includeAttempts: true })),
      pagination: { total, limit, offset },
    });
  } catch (err) {
    next(err);
  }
});

router.get("/decisions/:decision_id", async (req, res, next) => {
  try {
    const decisionId = validateDecisionId(req.params.decision_id);
    const decision = await getDecisionById(decisionId);
    res.json(serializeDecision(decision, { includeAttempts: true }));
  } catch (err) {
    next(err);
  }
});

router.post("/decisions/:decision_id/approve", async (req, res, next) => {
  try {
    const decisionId = validateDecisionId(req.params.decision_id);
    const idempotencyKey = validateIdempotencyKeyHeader(req.get("Idempotency-Key"));
    const modeOverride = extractModeOverride(req);
    const { decision, idempotentReplay, httpStatus } = await approveDecision(
      decisionId,
      idempotencyKey,
      modeOverride
    );

    res.status(httpStatus).json({
      ...serializeDecision(decision, { includeAttempts: true }),
      idempotent_replay: idempotentReplay,
    });
  } catch (err) {
    next(err);
  }
});

router.post("/decisions/:decision_id/reject", async (req, res, next) => {
  try {
    const decisionId = validateDecisionId(req.params.decision_id);
    const decision = await rejectDecision(decisionId);
    res.json(serializeDecision(decision, { includeAttempts: true }));
  } catch (err) {
    next(err);
  }
});

router.post("/decisions/:decision_id/retry-handoff", async (req, res, next) => {
  try {
    const decisionId = validateDecisionId(req.params.decision_id);
    const modeOverride = extractModeOverride(req);
    const { decision, httpStatus } = await retryHandoff(decisionId, modeOverride);
    res.status(httpStatus).json(serializeDecision(decision, { includeAttempts: true }));
  } catch (err) {
    next(err);
  }
});

export default router;
