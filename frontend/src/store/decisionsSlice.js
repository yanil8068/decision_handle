import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { api } from "../api/client";

export const fetchMockConfig = createAsyncThunk(
  "decisions/fetchMockConfig",
  async (_, { rejectWithValue }) => {
    try {
      return await api.getMockConfig();
    } catch (err) {
      return rejectWithValue({ message: err.message });
    }
  }
);

export const updateMockMode = createAsyncThunk(
  "decisions/updateMockMode",
  async (mode, { rejectWithValue }) => {
    try {
      return await api.updateMockConfig({ mode });
    } catch (err) {
      return rejectWithValue({ message: err.message });
    }
  }
);

export const fetchDecisions = createAsyncThunk(
  "decisions/fetchDecisions",
  async (filters = {}, { rejectWithValue }) => {
    try {
      return await api.listDecisions(filters);
    } catch (err) {
      return rejectWithValue({ message: err.message, status: err.status || null });
    }
  }
);

export const fetchDecisionDetail = createAsyncThunk(
  "decisions/fetchDecisionDetail",
  async (decisionId, { rejectWithValue }) => {
    try {
      return await api.getDecision(decisionId);
    } catch (err) {
      return rejectWithValue({ message: err.message, status: err.status || null });
    }
  }
);

export const createDecision = createAsyncThunk(
  "decisions/createDecision",
  async (payload, { rejectWithValue }) => {
    try {
      return await api.createDecision(payload);
    } catch (err) {
      return rejectWithValue({
        message: err.message,
        status: err.status || null,
        details: err.details || null,
      });
    }
  }
);

export const approveDecision = createAsyncThunk(
  "decisions/approveDecision",
  async (decisionId, { rejectWithValue }) => {
    try {
      return await api.approveDecision(decisionId);
    } catch (err) {
      return rejectWithValue({
        message: err.message,
        status: err.status || null,
        payload: err.payload || null,
      });
    }
  }
);

export const rejectDecision = createAsyncThunk(
  "decisions/rejectDecision",
  async (decisionId, { rejectWithValue }) => {
    try {
      return await api.rejectDecision(decisionId);
    } catch (err) {
      return rejectWithValue({ message: err.message, status: err.status || null });
    }
  }
);

export const retryHandoff = createAsyncThunk(
  "decisions/retryHandoff",
  async (decisionId, { rejectWithValue }) => {
    try {
      return await api.retryHandoff(decisionId);
    } catch (err) {
      return rejectWithValue({
        message: err.message,
        status: err.status || null,
        payload: err.payload || null,
      });
    }
  }
);

function upsertListItem(list, updated) {
  const idx = list.findIndex((item) => item.decision_id === updated.decision_id);
  if (idx === -1) {
    list.unshift(updated);
  } else {
    list[idx] = updated;
  }
}

const initialState = {
  items: [],
  total: 0,
  selectedId: null,
  selectedDecision: null,
  mockConfig: { mode: "accept", timeout_delay_ms: 6000 },
  loadingList: false,
  loadingDetail: false,
  mutating: false,
  feedback: null,
};

const decisionsSlice = createSlice({
  name: "decisions",
  initialState,
  reducers: {
    setSelectedId(state, action) {
      state.selectedId = action.payload;
    },
    clearFeedback(state) {
      state.feedback = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchMockConfig.fulfilled, (state, action) => {
        state.mockConfig = action.payload;
      })
      .addCase(updateMockMode.fulfilled, (state, action) => {
        state.mockConfig = action.payload;
        state.feedback = {
          type: "info",
          message: `Mock webhook mode switched to "${action.payload.mode}".`,
        };
      })
      .addCase(updateMockMode.rejected, (state, action) => {
        state.feedback = {
          type: "error",
          message: action.payload?.message || "Failed to update mock webhook mode.",
        };
      })
      .addCase(fetchDecisions.pending, (state) => {
        state.loadingList = true;
      })
      .addCase(fetchDecisions.fulfilled, (state, action) => {
        state.loadingList = false;
        state.items = action.payload.items;
        state.total = action.payload.pagination.total;
        const stillInList = state.selectedId
          ? state.items.some((item) => item.decision_id === state.selectedId)
          : false;

        if (!stillInList) {
          state.selectedId = state.items.length > 0 ? state.items[0].decision_id : null;
          state.selectedDecision = null;
        }
      })
      .addCase(fetchDecisions.rejected, (state, action) => {
        state.loadingList = false;
        state.feedback = {
          type: "error",
          message: action.payload?.message || "Failed to load decisions.",
        };
      })
      .addCase(fetchDecisionDetail.pending, (state) => {
        state.loadingDetail = true;
      })
      .addCase(fetchDecisionDetail.fulfilled, (state, action) => {
        state.loadingDetail = false;
        state.selectedDecision = action.payload;
        state.selectedId = action.payload.decision_id;
      })
      .addCase(fetchDecisionDetail.rejected, (state, action) => {
        state.loadingDetail = false;
        if (action.payload?.status === 404) {
          state.selectedDecision = null;
          state.selectedId = null;
        }
        state.feedback = {
          type: "error",
          message: action.payload?.message || "Failed to fetch decision details.",
        };
      })
      .addCase(createDecision.pending, (state) => {
        state.mutating = true;
      })
      .addCase(createDecision.fulfilled, (state, action) => {
        state.mutating = false;
        upsertListItem(state.items, { ...action.payload, handoff_attempts: [] });
        state.total += 1;
        state.selectedId = action.payload.decision_id;
        state.selectedDecision = { ...action.payload, handoff_attempts: [] };
        state.feedback = {
          type: "success",
          message: `Decision ${action.payload.decision_id} created with status PENDING_APPROVAL.`,
        };
      })
      .addCase(createDecision.rejected, (state, action) => {
        state.mutating = false;
        state.feedback = {
          type: "error",
          message: action.payload?.message || "Failed to create decision.",
        };
      })
      .addCase(approveDecision.pending, (state) => {
        state.mutating = true;
        state.feedback = null;
      })
      .addCase(approveDecision.fulfilled, (state, action) => {
        state.mutating = false;
        upsertListItem(state.items, action.payload);
        state.selectedDecision = action.payload;
        state.feedback = action.payload.idempotent_replay
          ? {
              type: "info",
              message: `Idempotent replay (HTTP 200): Decision was already accepted. No duplicate webhook call was sent.`,
            }
          : {
              type: "success",
              message: `HANDOFF_ACCEPTED — Workflow accepted action ${action.payload.action_id}. Delivery is not yet confirmed.`,
            };
      })
      .addCase(approveDecision.rejected, (state, action) => {
        state.mutating = false;
        // 502 / 504 returns the updated decision payload with HANDOFF_FAILED status
        if (action.payload?.payload?.decision_id) {
          upsertListItem(state.items, action.payload.payload);
          state.selectedDecision = action.payload.payload;
        }
        const statusLabel = action.payload?.status ? ` (HTTP ${action.payload.status})` : "";
        state.feedback = {
          type: "error",
          message: `${action.payload?.message || "Approval failed."}${statusLabel}`,
        };
      })
      .addCase(rejectDecision.pending, (state) => {
        state.mutating = true;
        state.feedback = null;
      })
      .addCase(rejectDecision.fulfilled, (state, action) => {
        state.mutating = false;
        upsertListItem(state.items, action.payload);
        state.selectedDecision = action.payload;
        state.feedback = {
          type: "info",
          message: `Decision ${action.payload.decision_id} marked REJECTED. No webhook was called.`,
        };
      })
      .addCase(rejectDecision.rejected, (state, action) => {
        state.mutating = false;
        state.feedback = {
          type: "error",
          message: action.payload?.message || "Failed to reject decision.",
        };
      })
      .addCase(retryHandoff.pending, (state) => {
        state.mutating = true;
        state.feedback = null;
      })
      .addCase(retryHandoff.fulfilled, (state, action) => {
        state.mutating = false;
        upsertListItem(state.items, action.payload);
        state.selectedDecision = action.payload;
        const latest = action.payload.handoff_attempts?.[0];
        const dupNote = latest?.response_body?.duplicate ? " (receiver deduplicated replay)" : "";
        state.feedback = {
          type: "success",
          message: `Retry succeeded on attempt #${latest?.attempt_number ?? "?"}${dupNote}. Reused action_id ${action.payload.action_id}.`,
        };
      })
      .addCase(retryHandoff.rejected, (state, action) => {
        state.mutating = false;
        if (action.payload?.payload?.decision_id) {
          upsertListItem(state.items, action.payload.payload);
          state.selectedDecision = action.payload.payload;
        }
        const statusLabel = action.payload?.status ? ` (HTTP ${action.payload.status})` : "";
        state.feedback = {
          type: "error",
          message: `${action.payload?.message || "Retry handoff failed."}${statusLabel}`,
        };
      });
  },
});

export const { setSelectedId, clearFeedback } = decisionsSlice.actions;
export default decisionsSlice.reducer;
