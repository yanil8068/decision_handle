const STATUS_STYLES = {
  PENDING_APPROVAL: { label: "PENDING_APPROVAL", className: "badge badge-pending" },
  HANDOFF_IN_PROGRESS: { label: "HANDOFF_IN_PROGRESS", className: "badge badge-progress" },
  HANDOFF_ACCEPTED: { label: "HANDOFF_ACCEPTED", className: "badge badge-accepted" },
  HANDOFF_FAILED: { label: "HANDOFF_FAILED", className: "badge badge-failed" },
  REJECTED: { label: "REJECTED", className: "badge badge-rejected" },
  ACCEPTED: { label: "ACCEPTED", className: "badge badge-accepted" },
  FAILED: { label: "FAILED", className: "badge badge-failed" },
  TIMEOUT: { label: "TIMEOUT", className: "badge badge-timeout" },
  IN_PROGRESS: { label: "IN_PROGRESS", className: "badge badge-progress" },
};

export default function StatusBadge({ status }) {
  const style = STATUS_STYLES[status] || { label: status, className: "badge badge-rejected" };
  return <span className={style.className}>{style.label}</span>;
}
