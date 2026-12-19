import { useState } from "react";

export default function CreateDecisionModal({ isOpen, submitting, onClose, onSubmit }) {
  const [customerRef, setCustomerRef] = useState("C1001");
  const [decision, setDecision] = useState("nudge");
  const [reasonCodesText, setReasonCodesText] = useState("ELIGIBLE_FOR_REACTIVATION");
  const [recommendedAction, setRecommendedAction] = useState("SEND_REACTIVATION_MESSAGE");
  const [approvalRequired, setApprovalRequired] = useState(true);
  const [formError, setFormError] = useState(null);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError(null);

    const reasonCodes = reasonCodesText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (!customerRef.trim() || !decision.trim() || !recommendedAction.trim() || reasonCodes.length === 0) {
      setFormError("All fields are required and at least one reason code must be provided.");
      return;
    }

    const ok = await onSubmit({
      customer_ref: customerRef.trim(),
      decision: decision.trim(),
      reason_codes: reasonCodes,
      recommended_action: recommendedAction.trim(),
      approval_required: approvalRequired,
    });

    if (ok) {
      onClose();
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Create Decision</h2>
          <button className="close-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          {formError && <div className="form-error">{formError}</div>}

          <label>
            <span>customer_ref</span>
            <input
              type="text"
              value={customerRef}
              onChange={(e) => setCustomerRef(e.target.value)}
              placeholder="C1001"
              required
            />
          </label>

          <label>
            <span>decision</span>
            <input
              type="text"
              value={decision}
              onChange={(e) => setDecision(e.target.value)}
              placeholder="nudge"
              required
            />
          </label>

          <label>
            <span>reason_codes (comma-separated)</span>
            <input
              type="text"
              value={reasonCodesText}
              onChange={(e) => setReasonCodesText(e.target.value)}
              placeholder="ELIGIBLE_FOR_REACTIVATION"
              required
            />
          </label>

          <label>
            <span>recommended_action</span>
            <input
              type="text"
              value={recommendedAction}
              onChange={(e) => setRecommendedAction(e.target.value)}
              placeholder="SEND_REACTIVATION_MESSAGE"
              required
            />
          </label>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={approvalRequired}
              onChange={(e) => setApprovalRequired(e.target.checked)}
            />
            <span>approval_required</span>
          </label>

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Creating..." : "Create Decision"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
