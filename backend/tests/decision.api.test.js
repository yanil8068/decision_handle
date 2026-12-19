import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/db/prisma.js";

const app = createApp();
let server;
let originalWebhookUrl;
let originalTimeoutMs;
let originalMockTimeoutDelayMs;
const createdDecisionIds = [];
const createdIdempotencyKeys = [];

function trackDecision(id) {
  createdDecisionIds.push(id);
  createdIdempotencyKeys.push(`handoff:${id}`);
}

describe("VYNQE Decision Handoff API", () => {
  beforeAll(async () => {
    originalWebhookUrl = env.WEBHOOK_URL;
    originalTimeoutMs = env.WEBHOOK_TIMEOUT_MS;
    originalMockTimeoutDelayMs = env.MOCK_WEBHOOK_TIMEOUT_DELAY_MS;

    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", resolve);
    });

    const { port } = server.address();
    env.WEBHOOK_URL = `http://127.0.0.1:${port}/api/mock-n8n/webhook`;
    env.WEBHOOK_TIMEOUT_MS = 800;
    env.MOCK_WEBHOOK_TIMEOUT_DELAY_MS = 1500;
  });

  afterAll(async () => {
    env.WEBHOOK_URL = originalWebhookUrl;
    env.WEBHOOK_TIMEOUT_MS = originalTimeoutMs;
    env.MOCK_WEBHOOK_TIMEOUT_DELAY_MS = originalMockTimeoutDelayMs;

    if (createdIdempotencyKeys.length > 0) {
      await prisma.mockWebhookReceipt.deleteMany({
        where: { idempotencyKey: { in: createdIdempotencyKeys } },
      });
    }

    if (createdDecisionIds.length > 0) {
      await prisma.decision.deleteMany({
        where: { decisionId: { in: createdDecisionIds } },
      });
    }

    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
  });

  it("reports healthy status with database connected", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.database).toBe("connected");
  });

  it("returns 400 validation errors on invalid decision payload", async () => {
    const res = await request(app).post("/api/decisions").send({
      customer_ref: "",
      reason_codes: [],
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Array.isArray(res.body.error.details)).toBe(true);
    expect(res.body.error.details.length).toBeGreaterThanOrEqual(3);
  });

  it("returns 404 when fetching a missing decision", async () => {
    const res = await request(app).get("/api/decisions/DEC_does_not_exist");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("DECISION_NOT_FOUND");
  });

  it("creates and fetches a decision with PENDING_APPROVAL status", async () => {
    const createRes = await request(app)
      .post("/api/decisions")
      .send({
        customer_ref: "TEST_C1001",
        decision: "nudge",
        reason_codes: ["ELIGIBLE_FOR_REACTIVATION"],
        recommended_action: "SEND_REACTIVATION_MESSAGE",
        approval_required: true,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.decision_id).toMatch(/^DEC_/);
    expect(createRes.body.status).toBe("PENDING_APPROVAL");
    expect(createRes.body.contract_version).toBe("1.0");
    expect(createRes.body.created_at).toBeTruthy();

    trackDecision(createRes.body.decision_id);

    const fetchRes = await request(app).get(`/api/decisions/${createRes.body.decision_id}`);
    expect(fetchRes.status).toBe(200);
    expect(fetchRes.body.decision_id).toBe(createRes.body.decision_id);
    expect(fetchRes.body.customer_ref).toBe("TEST_C1001");
    expect(fetchRes.body.handoff_attempts).toEqual([]);
  });

  it("approves decision, creates action_id/tracking_id, calls mock webhook, and blocks duplicate approval", async () => {
    const created = await request(app)
      .post("/api/decisions")
      .send({
        customer_ref: "TEST_APPROVE_OK",
        decision: "nudge",
        reason_codes: ["ELIGIBLE_FOR_REACTIVATION"],
        recommended_action: "SEND_REACTIVATION_MESSAGE",
        approval_required: true,
      });
    trackDecision(created.body.decision_id);

    const approveRes = await request(app).post(
      `/api/decisions/${created.body.decision_id}/approve`
    );

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.status).toBe("HANDOFF_ACCEPTED");
    expect(approveRes.body.action_id).toMatch(/^ACT_/);
    expect(approveRes.body.tracking_id).toMatch(/^TRK_/);
    expect(approveRes.body.idempotent_replay).toBe(false);
    expect(approveRes.body.delivery_status).toBe("NOT_CONFIRMED_WORKFLOW_ACCEPTED_ONLY");
    expect(approveRes.body.handoff_attempts).toHaveLength(1);
    expect(approveRes.body.handoff_attempts[0].http_status).toBe(202);
    expect(approveRes.body.handoff_attempts[0].outcome).toBe("ACCEPTED");
    expect(approveRes.body.handoff_attempts[0].response_body.duplicate).toBe(false);

    // Repeat approval — must return original IDs without creating another attempt
    const replayRes = await request(app).post(
      `/api/decisions/${created.body.decision_id}/approve`
    );

    expect(replayRes.status).toBe(200);
    expect(replayRes.body.idempotent_replay).toBe(true);
    expect(replayRes.body.action_id).toBe(approveRes.body.action_id);
    expect(replayRes.body.tracking_id).toBe(approveRes.body.tracking_id);
    expect(replayRes.body.handoff_attempts).toHaveLength(1);
  });

  it("handles concurrent duplicate approvals so only one webhook handoff executes", async () => {
    const created = await request(app)
      .post("/api/decisions")
      .send({
        customer_ref: "TEST_CONCURRENT",
        decision: "nudge",
        reason_codes: ["ELIGIBLE_FOR_REACTIVATION"],
        recommended_action: "SEND_REACTIVATION_MESSAGE",
      });
    trackDecision(created.body.decision_id);

    const [resA, resB] = await Promise.all([
      request(app).post(`/api/decisions/${created.body.decision_id}/approve`),
      request(app).post(`/api/decisions/${created.body.decision_id}/approve`),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses[0]).toBe(200);
    expect([200, 409]).toContain(statuses[1]);

    const finalFetch = await request(app).get(`/api/decisions/${created.body.decision_id}`);
    expect(finalFetch.body.status).toBe("HANDOFF_ACCEPTED");
    expect(finalFetch.body.handoff_attempts).toHaveLength(1);
  });

  it("rejects a pending decision without calling the webhook and prevents later approval", async () => {
    const created = await request(app)
      .post("/api/decisions")
      .send({
        customer_ref: "TEST_REJECT",
        decision: "nudge",
        reason_codes: ["MANUAL_HOLD"],
        recommended_action: "SEND_REACTIVATION_MESSAGE",
      });
    trackDecision(created.body.decision_id);

    const rejectRes = await request(app).post(
      `/api/decisions/${created.body.decision_id}/reject`
    );
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.status).toBe("REJECTED");
    expect(rejectRes.body.action_id).toBeNull();
    expect(rejectRes.body.tracking_id).toBeNull();
    expect(rejectRes.body.reviewed_at).toBeTruthy();
    expect(rejectRes.body.handoff_attempts).toHaveLength(0);

    const approveAfterReject = await request(app).post(
      `/api/decisions/${created.body.decision_id}/approve`
    );
    expect(approveAfterReject.status).toBe(409);

    const rejectAgain = await request(app).post(
      `/api/decisions/${created.body.decision_id}/reject`
    );
    expect(rejectAgain.status).toBe(409);
  });

  it("records HANDOFF_FAILED on webhook 500 error and succeeds on retry reusing action_id & tracking_id", async () => {
    const created = await request(app)
      .post("/api/decisions")
      .send({
        customer_ref: "TEST_FAIL_RETRY",
        decision: "nudge",
        reason_codes: ["ELIGIBLE_FOR_REACTIVATION"],
        recommended_action: "SEND_REACTIVATION_MESSAGE",
      });
    trackDecision(created.body.decision_id);

    const failRes = await request(app)
      .post(`/api/decisions/${created.body.decision_id}/approve`)
      .set("X-Mock-Webhook-Mode", "fail");

    expect(failRes.status).toBe(502);
    expect(failRes.body.status).toBe("HANDOFF_FAILED");
    expect(failRes.body.action_id).toMatch(/^ACT_/);
    expect(failRes.body.tracking_id).toMatch(/^TRK_/);
    expect(failRes.body.handoff_attempts).toHaveLength(1);
    expect(failRes.body.handoff_attempts[0].http_status).toBe(500);
    expect(failRes.body.handoff_attempts[0].outcome).toBe("FAILED");

    // Repeated /approve after failure should direct caller to /retry-handoff
    const blockedApprove = await request(app).post(
      `/api/decisions/${created.body.decision_id}/approve`
    );
    expect(blockedApprove.status).toBe(409);
    expect(blockedApprove.body.error.code).toBe("HANDOFF_PREVIOUSLY_FAILED");

    // Explicit retry succeeds and preserves action_id / tracking_id
    const retryRes = await request(app)
      .post(`/api/decisions/${created.body.decision_id}/retry-handoff`)
      .set("X-Mock-Webhook-Mode", "accept");

    expect(retryRes.status).toBe(200);
    expect(retryRes.body.status).toBe("HANDOFF_ACCEPTED");
    expect(retryRes.body.action_id).toBe(failRes.body.action_id);
    expect(retryRes.body.tracking_id).toBe(failRes.body.tracking_id);
    expect(retryRes.body.handoff_attempts).toHaveLength(2);
    expect(retryRes.body.handoff_attempts[0].attempt_number).toBe(2);
    expect(retryRes.body.handoff_attempts[0].outcome).toBe("ACCEPTED");
    expect(retryRes.body.handoff_attempts[1].attempt_number).toBe(1);
    expect(retryRes.body.handoff_attempts[1].outcome).toBe("FAILED");
  });

  it("handles webhook timeout ambiguity and deduplicates cleanly on retry", async () => {
    const created = await request(app)
      .post("/api/decisions")
      .send({
        customer_ref: "TEST_TIMEOUT",
        decision: "nudge",
        reason_codes: ["ELIGIBLE_FOR_REACTIVATION"],
        recommended_action: "SEND_REACTIVATION_MESSAGE",
      });
    trackDecision(created.body.decision_id);

    // Timeout mode persists receipt in mock_webhook_receipts before delaying past client timeout
    const timeoutRes = await request(app)
      .post(`/api/decisions/${created.body.decision_id}/approve`)
      .set("X-Mock-Webhook-Mode", "timeout");

    expect(timeoutRes.status).toBe(504);
    expect(timeoutRes.body.status).toBe("HANDOFF_FAILED");
    expect(timeoutRes.body.handoff_attempts[0].outcome).toBe("TIMEOUT");
    expect(timeoutRes.body.handoff_attempts[0].http_status).toBeNull();
    expect(timeoutRes.body.handoff_attempts[0].error_message).toMatch(/may have accepted/i);

    // Wait briefly so the mock webhook finishes sleeping before retry
    await new Promise((resolve) => setTimeout(resolve, 900));

    // Retry sends the same idempotency_key -> receiver detects existing receipt and returns duplicate: true
    const retryRes = await request(app)
      .post(`/api/decisions/${created.body.decision_id}/retry-handoff`)
      .set("X-Mock-Webhook-Mode", "accept");

    expect(retryRes.status).toBe(200);
    expect(retryRes.body.status).toBe("HANDOFF_ACCEPTED");
    expect(retryRes.body.handoff_attempts[0].response_body.duplicate).toBe(true);
    expect(retryRes.body.action_id).toBe(timeoutRes.body.action_id);
  });
});
