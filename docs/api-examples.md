# API Examples (curl)

Base URL: `http://localhost:4000/api`

## 1. Health Check
```bash
curl http://localhost:4000/api/health
```

## 2. Create a Decision (`PENDING_APPROVAL`)
```bash
curl -X POST http://localhost:4000/api/decisions \
  -H "Content-Type: application/json" \
  -d '{
    "customer_ref": "C1001",
    "decision": "nudge",
    "reason_codes": ["ELIGIBLE_FOR_REACTIVATION"],
    "recommended_action": "SEND_REACTIVATION_MESSAGE",
    "approval_required": true
  }'
```

## 3. List Decisions
```bash
curl "http://localhost:4000/api/decisions?status=PENDING_APPROVAL&limit=20&offset=0"
```

## 4. Fetch a Single Decision
```bash
curl http://localhost:4000/api/decisions/DEC_REPLACE_ME
```

## 5. Approve Decision & Trigger Mock Webhook (`HANDOFF_ACCEPTED`)
```bash
curl -X POST http://localhost:4000/api/decisions/DEC_REPLACE_ME/approve \
  -H "Idempotency-Key: custom-key-optional"
```

## 6. Repeat Approval (Idempotent Replay — no duplicate webhook call)
```bash
curl -X POST http://localhost:4000/api/decisions/DEC_REPLACE_ME/approve
```
Returns `200 OK` with `"idempotent_replay": true` and the original `action_id` and `tracking_id`.

## 7. Reject Decision (`REJECTED`)
```bash
curl -X POST http://localhost:4000/api/decisions/DEC_REPLACE_ME/reject
```

## 8. Simulate Webhook Failure (`500` → `HANDOFF_FAILED`)
```bash
curl -X POST http://localhost:4000/api/decisions/DEC_REPLACE_ME/approve \
  -H "X-Mock-Webhook-Mode: fail"
```

## 9. Retry a Failed Handoff (reuses `action_id`, `tracking_id`, `idempotency_key`)
```bash
curl -X POST http://localhost:4000/api/decisions/DEC_REPLACE_ME/retry-handoff \
  -H "X-Mock-Webhook-Mode: accept"
```

## 10. Simulate Timeout Ambiguity (`504` → retry deduplicates)
```bash
curl -X POST http://localhost:4000/api/decisions/DEC_REPLACE_ME/approve \
  -H "X-Mock-Webhook-Mode: timeout"
```

## 11. Toggle Global Mock Webhook Mode
```bash
curl http://localhost:4000/api/mock-n8n/config

curl -X PATCH http://localhost:4000/api/mock-n8n/config \
  -H "Content-Type: application/json" \
  -d '{"mode": "accept"}'
```
