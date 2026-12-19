import AttemptsTable from "./AttemptsTable";
import StatusBadge from "./StatusBadge";

function formatDateTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString();
}

export default function DecisionDetail({
  decision,
  loading,
  mutating,
  onApprove,
  onReject,
  onRetry,
}) {
  if (loading && !decision) {
    return (
      <section className="panel detail-panel">
        <div className="empty-state">Loading decision details...</div>
      </section>
    );
  }

  if (!decision) {
    return (
      <section className="panel detail-panel">
        <div className="empty-state">
          Select a decision from the left to inspect its payload, status, and webhook handoff
          attempts.
        </div>
      </section>
    );
  }

  const isPending = decision.status === "PENDING_APPROVAL";
  const isAccepted = decision.status === "HANDOFF_ACCEPTED";
  const isFailed = decision.status === "HANDOFF_FAILED";

  return (
    <section className="panel detail-panel">
      <div className="detail-header">
        <div>
          <div className="detail-id mono">{decision.decision_id}</div>
          <h2>{decision.customer_ref}</h2>
        </div>
        <StatusBadge status={decision.status} />
      </div>

      <div className="action-bar">
        {isPending && (
          <>
            <button
              className="btn btn-approve"
              disabled={mutating}
              onClick={() => onApprove(decision.decision_id)}
            >
              {mutating ? "Calling Webhook..." : "Approve & Handoff"}
            </button>
            <button
              className="btn btn-reject"
              disabled={mutating}
              onClick={() => onReject(decision.decision_id)}
            >
              Reject
            </button>
          </>
        )}

        {isFailed && (
          <button
            className="btn btn-approve"
            disabled={mutating}
            onClick={() => onRetry(decision.decision_id)}
          >
            {mutating ? "Retrying..." : "Retry Handoff"}
          </button>
        )}

        {isAccepted && (
          <button
            className="btn btn-secondary"
            disabled={mutating}
            onClick={() => onApprove(decision.decision_id)}
            title="Sends POST /approve again to verify idempotency"
          >
            {mutating ? "Checking..." : "Test Duplicate Approve"}
          </button>
        )}
      </div>

      <div className="detail-grid">
        <div className="kv-card">
          <div className="kv-label">Status</div>
          <div className="kv-value mono">{decision.status}</div>
        </div>
        <div className="kv-card">
          <div className="kv-label">Recommended Action</div>
          <div className="kv-value mono">{decision.recommended_action}</div>
        </div>
        <div className="kv-card">
          <div className="kv-label">Customer Ref</div>
          <div className="kv-value mono">{decision.customer_ref}</div>
        </div>
        <div className="kv-card">
          <div className="kv-label">Decision</div>
          <div className="kv-value">{decision.decision}</div>
        </div>
        <div className="kv-card">
          <div className="kv-label">Approval Required</div>
          <div className="kv-value">{decision.approval_required ? "true" : "false"}</div>
        </div>
        <div className="kv-card">
          <div className="kv-label">Contract Version</div>
          <div className="kv-value mono">{decision.contract_version}</div>
        </div>
        <div className="kv-card kv-wide">
          <div className="kv-label">Reason Codes</div>
          <div className="chip-group">
            {(decision.reason_codes || []).map((code) => (
              <span key={code} className="reason-chip mono">
                {code}
              </span>
            ))}
          </div>
        </div>
      </div>

      <h3 className="section-heading">Handoff Identifiers</h3>
      <div className="detail-grid">
        <div className="kv-card">
          <div className="kv-label">action_id</div>
          <div className="kv-value mono">{decision.action_id || "—"}</div>
        </div>
        <div className="kv-card">
          <div className="kv-label">tracking_id</div>
          <div className="kv-value mono">{decision.tracking_id || "—"}</div>
        </div>
        <div className="kv-card kv-wide">
          <div className="kv-label">idempotency_key</div>
          <div className="kv-value mono">{decision.idempotency_key || "—"}</div>
        </div>
      </div>

      <h3 className="section-heading">Timestamps</h3>
      <div className="detail-grid three-col">
        <div className="kv-card">
          <div className="kv-label">created_at</div>
          <div className="kv-value small-text">{formatDateTime(decision.created_at)}</div>
        </div>
        <div className="kv-card">
          <div className="kv-label">reviewed_at</div>
          <div className="kv-value small-text">{formatDateTime(decision.reviewed_at)}</div>
        </div>
        <div className="kv-card">
          <div className="kv-label">updated_at</div>
          <div className="kv-value small-text">{formatDateTime(decision.updated_at)}</div>
        </div>
      </div>

      <h3 className="section-heading">
        Handoff Attempts{" "}
        <span className="count-chip">{decision.handoff_attempts?.length || 0}</span>
      </h3>
      <AttemptsTable attempts={decision.handoff_attempts || []} />
    </section>
  );
}
