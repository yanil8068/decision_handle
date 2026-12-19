import { Router } from "express";
import { env } from "../config/env.js";
import { prisma } from "../db/prisma.js";
import { AppError } from "../utils/errors.js";
import { generateWorkflowExecutionId } from "../utils/ids.js";
import { VALID_MOCK_MODES } from "../utils/validators.js";

const router = Router();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getOrCreateReceipt(idempotencyKey) {
  try {
    const receipt = await prisma.mockWebhookReceipt.create({
      data: {
        idempotencyKey,
        workflowExecutionId: generateWorkflowExecutionId(),
      },
    });
    return { receipt, duplicate: false };
  } catch (err) {
    // Unique constraint conflict means this idempotency key was already accepted by the workflow.
    if (err?.code === "P2002") {
      const existing = await prisma.mockWebhookReceipt.findUnique({
        where: { idempotencyKey },
      });
      if (existing) {
        return { receipt: existing, duplicate: true };
      }
    }
    throw err;
  }
}

// The actual webhook called on Approve and Retry
router.post("/mock-n8n/webhook", async (req, res, next) => {
  try {
    const headerMode = req.get("X-Mock-Webhook-Mode")?.trim().toLowerCase();
    const activeMode = VALID_MOCK_MODES.includes(headerMode) ? headerMode : env.MOCK_WEBHOOK_MODE;

    const idempotencyKey =
      req.get("Idempotency-Key")?.trim() ||
      (req.body?.decision_id ? `handoff:${req.body.decision_id}` : null);

    console.log(
      `[${new Date().toISOString()}] [MOCK WEBHOOK] Received | mode=${activeMode} | decision_id=${req.body?.decision_id ?? "none"} | idempotency_key=${idempotencyKey ?? "none"}`
    );

    if (!idempotencyKey) {
      throw new AppError(
        400,
        "MISSING_IDEMPOTENCY_KEY",
        "Mock webhook requires Idempotency-Key header or decision_id in body"
      );
    }

    if (activeMode === "fail") {
      console.log(
        `[${new Date().toISOString()}] [MOCK WEBHOOK] Returning simulated HTTP 500 | idempotency_key=${idempotencyKey}`
      );
      return res.status(500).json({
        accepted: false,
        error: "Simulated mock n8n webhook failure (mode=fail)",
        mode: activeMode,
      });
    }

    // Persist receipt before responding (including in timeout mode to simulate real timeout ambiguity).
    const { receipt, duplicate } = await getOrCreateReceipt(idempotencyKey);
    console.log(
      `[${new Date().toISOString()}] [MOCK WEBHOOK] Receipt ${duplicate ? "EXISTS (duplicate)" : "CREATED"} | workflow_execution_id=${receipt.workflowExecutionId} | idempotency_key=${idempotencyKey}`
    );

    if (activeMode === "timeout") {
      console.log(
        `[${new Date().toISOString()}] [MOCK WEBHOOK] Simulating timeout delay (${env.MOCK_WEBHOOK_TIMEOUT_DELAY_MS}ms) | idempotency_key=${idempotencyKey}`
      );
      await sleep(env.MOCK_WEBHOOK_TIMEOUT_DELAY_MS);
    }

    if (res.headersSent || res.destroyed) {
      console.log(
        `[${new Date().toISOString()}] [MOCK WEBHOOK] Client disconnected before response sent | idempotency_key=${idempotencyKey}`
      );
      return;
    }

    res.status(202).json({
      accepted: true,
      duplicate,
      workflow_execution_id: receipt.workflowExecutionId,
      decision_id: req.body?.decision_id ?? null,
      action_id: req.body?.action_id ?? null,
      tracking_id: req.body?.tracking_id ?? null,
      accepted_at: receipt.receivedAt.toISOString(),
      note: "Workflow accepted request; downstream message delivery is not yet confirmed.",
    });
  } catch (err) {
    next(err);
  }
});

export default router;
