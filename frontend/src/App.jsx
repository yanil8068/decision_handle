import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import CreateDecisionModal from "./components/CreateDecisionModal";
import DecisionDetail from "./components/DecisionDetail";
import DecisionList from "./components/DecisionList";
import Header from "./components/Header";
import {
  approveDecision,
  clearFeedback,
  createDecision,
  fetchDecisionDetail,
  fetchDecisions,
  rejectDecision,
  retryHandoff,
  setMockMode,
  setSelectedId,
} from "./store/decisionsSlice";

export default function App() {
  const dispatch = useDispatch();
  const {
    items,
    total,
    selectedId,
    selectedDecision,
    mockMode,
    loadingList,
    loadingDetail,
    mutating,
    feedback,
  } = useSelector((state) => state.decisions);

  const [createOpen, setCreateOpen] = useState(false);

  const refreshAll = () => {
    dispatch(fetchDecisions());
  };

  useEffect(() => {
    refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (selectedId) {
      dispatch(fetchDecisionDetail(selectedId));
    }
  }, [dispatch, selectedId]);

  const handleCreate = async (payload) => {
    const result = await dispatch(createDecision(payload));
    return createDecision.fulfilled.match(result);
  };

  return (
    <div className="app-shell">
      <Header
        mockMode={mockMode}
        onChangeMockMode={(mode) => dispatch(setMockMode(mode))}
        onOpenCreate={() => setCreateOpen(true)}
        onRefresh={refreshAll}
      />

      {feedback && (
        <div className={`feedback-banner feedback-${feedback.type}`}>
          <span>{feedback.message}</span>
          <button
            className="close-btn"
            onClick={() => dispatch(clearFeedback())}
            aria-label="Dismiss"
          >
            ×
          </button>
        </div>
      )}

      <main className="workspace-grid">
        <DecisionList
          items={items}
          total={total}
          selectedId={selectedId}
          loading={loadingList}
          onSelectDecision={(id) => dispatch(setSelectedId(id))}
        />

        <DecisionDetail
          decision={selectedDecision}
          loading={loadingDetail}
          mutating={mutating}
          onApprove={(id) => dispatch(approveDecision(id))}
          onReject={(id) => dispatch(rejectDecision(id))}
          onRetry={(id) => dispatch(retryHandoff(id))}
        />
      </main>

      <CreateDecisionModal
        isOpen={createOpen}
        submitting={mutating}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreate}
      />
    </div>
  );
}
