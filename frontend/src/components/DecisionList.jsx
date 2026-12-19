import StatusBadge from "./StatusBadge";

function formatShortTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function DecisionList({
  items,
  total,
  selectedId,
  loading,
  onSelectDecision,
}) {
  return (
    <section className="panel list-panel">
      <div className="panel-header">
        <h2>
          Decisions <span className="count-chip">{total}</span>
        </h2>
      </div>

      <div className="decision-list">
        {loading && items.length === 0 ? (
          <div className="empty-state">Loading decisions...</div>
        ) : items.length === 0 ? (
          <div className="empty-state">No decisions yet.</div>
        ) : (
          items.map((item) => (
            <button
              key={item.decision_id}
              className={`decision-row ${selectedId === item.decision_id ? "selected" : ""}`}
              onClick={() => onSelectDecision(item.decision_id)}
            >
              <div className="row-top">
                <span className="customer-ref">{item.customer_ref}</span>
                <StatusBadge status={item.status} />
              </div>
              <div className="row-action">{item.recommended_action}</div>
              <div className="row-meta">
                <span className="mono">{item.decision_id}</span>
                <span>{formatShortTime(item.created_at)}</span>
              </div>
            </button>
          ))
        )}
      </div>
    </section>
  );
}
