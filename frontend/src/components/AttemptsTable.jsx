import { useState } from "react";
import StatusBadge from "./StatusBadge";

function formatDateTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString();
}

export default function AttemptsTable({ attempts = [] }) {
  const [expandedId, setExpandedId] = useState(null);

  if (attempts.length === 0) {
    return (
      <div className="empty-attempts">
        No webhook attempts recorded yet. Rejected or pending decisions do not call the webhook.
      </div>
    );
  }

  return (
    <div className="attempts-wrapper">
      <table className="attempts-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Outcome</th>
            <th>HTTP</th>
            <th>Duration</th>
            <th>Started</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          {attempts.map((attempt) => {
            const isExpanded = expandedId === attempt.id;
            return (
              <tr key={attempt.id}>
                <td className="mono">#{attempt.attempt_number}</td>
                <td>
                  <StatusBadge status={attempt.outcome} />
                </td>
                <td className="mono">{attempt.http_status ?? "—"}</td>
                <td className="mono">
                  {attempt.duration_ms !== null ? `${attempt.duration_ms} ms` : "—"}
                </td>
                <td className="muted-cell">{formatDateTime(attempt.started_at)}</td>
                <td>
                  <button
                    className="link-btn"
                    onClick={() => setExpandedId(isExpanded ? null : attempt.id)}
                  >
                    {isExpanded ? "Hide" : "View"}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {attempts
        .filter((attempt) => attempt.id === expandedId)
        .map((attempt) => (
          <div key={`detail-${attempt.id}`} className="attempt-detail-box">
            {attempt.error_message && (
              <div className="attempt-error">
                <strong>Error:</strong> {attempt.error_message}
              </div>
            )}
            <div className="attempt-json-label">Webhook Response Body</div>
            <pre className="json-pre">
              {attempt.response_body ? JSON.stringify(attempt.response_body, null, 2) : "null"}
            </pre>
          </div>
        ))}
    </div>
  );
}
