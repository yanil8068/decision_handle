import { env } from "../config/env.js";

export async function sendDecisionWebhook({ payload, idempotencyKey, modeOverride = null }) {
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), env.WEBHOOK_TIMEOUT_MS);

  const headers = {
    "Content-Type": "application/json",
    "Idempotency-Key": idempotencyKey,
  };

  if (modeOverride) {
    headers["X-Mock-Webhook-Mode"] = modeOverride;
  }

  const startedAt = Date.now();
  console.log(
    `[${new Date(startedAt).toISOString()}] [WEBHOOK OUT] --> POST ${env.WEBHOOK_URL} | decision_id=${payload.decision_id} | action_id=${payload.action_id} | idempotency_key=${idempotencyKey}`
  );

  try {
    const response = await fetch(env.WEBHOOK_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const durationMs = Date.now() - startedAt;
    const rawText = await response.text();
    let responseBody = null;
    if (rawText) {
      try {
        responseBody = JSON.parse(rawText);
      } catch {
        responseBody = { raw: rawText.slice(0, 2000) };
      }
    }

    if (response.ok) {
      console.log(
        `[${new Date().toISOString()}] [WEBHOOK OUT] <-- ACCEPTED HTTP ${response.status} (${durationMs}ms) | decision_id=${payload.decision_id} | duplicate=${Boolean(responseBody?.duplicate)}`
      );
      return {
        outcome: "ACCEPTED",
        httpStatus: response.status,
        responseBody,
        errorMessage: null,
      };
    }

    console.log(
      `[${new Date().toISOString()}] [WEBHOOK OUT] <-- FAILED HTTP ${response.status} (${durationMs}ms) | decision_id=${payload.decision_id}`
    );
    return {
      outcome: "FAILED",
      httpStatus: response.status,
      responseBody,
      errorMessage: `Webhook responded with HTTP ${response.status}`,
    };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    if (err?.name === "AbortError") {
      console.log(
        `[${new Date().toISOString()}] [WEBHOOK OUT] <-- TIMEOUT after ${durationMs}ms | decision_id=${payload.decision_id} | idempotency_key=${idempotencyKey}`
      );
      return {
        outcome: "TIMEOUT",
        httpStatus: null,
        responseBody: null,
        errorMessage: `Webhook timed out after ${env.WEBHOOK_TIMEOUT_MS}ms; downstream workflow may have accepted the request.`,
      };
    }

    console.log(
      `[${new Date().toISOString()}] [WEBHOOK OUT] <-- NETWORK ERROR (${durationMs}ms) | decision_id=${payload.decision_id} | error=${err?.message}`
    );
    return {
      outcome: "FAILED",
      httpStatus: null,
      responseBody: null,
      errorMessage: err?.message || "Network error while calling webhook",
    };
  } finally {
    clearTimeout(timeoutHandle);
  }
}
