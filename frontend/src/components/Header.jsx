export default function Header({ mockMode, onChangeMockMode, onOpenCreate, onRefresh }) {
  return (
    <header className="header">
      <div className="header-brand">
        <div className="brand-mark">V</div>
        <div>
          <h1>Decision Handoff Console</h1>
          <p className="subtitle">Review recommendations and trigger mock n8n workflow handoffs</p>
        </div>
      </div>

      <div className="header-controls">
        <label className="mode-control" title="Controls how /api/mock-n8n/webhook responds">
          <span>Mock Webhook</span>
          <select value={mockMode} onChange={(e) => onChangeMockMode(e.target.value)}>
            <option value="accept">Accept (202)</option>
            <option value="fail">Fail (500)</option>
            <option value="timeout">Timeout (delay)</option>
          </select>
        </label>

        <button className="btn btn-secondary" onClick={onRefresh}>
          Refresh
        </button>

        <button className="btn btn-primary" onClick={onOpenCreate}>
          + New Decision
        </button>
      </div>
    </header>
  );
}
