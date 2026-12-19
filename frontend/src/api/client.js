const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api").replace(
  /\/+$/,
  ""
);

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
  }

  if (!response.ok) {
    const error = new Error(
      data?.error?.message || data?.delivery_note || `Request failed with HTTP ${response.status}`
    );
    error.status = response.status;
    error.code = data?.error?.code || null;
    error.details = data?.error?.details || null;
    error.payload = data;
    throw error;
  }

  return data;
}

export const api = {
  listDecisions: ({ status, customerRef } = {}) => {
    const params = new URLSearchParams();
    if (status && status !== "ALL") params.set("status", status);
    if (customerRef) params.set("customer_ref", customerRef);
    const qs = params.toString();
    return request(`/decisions${qs ? `?${qs}` : ""}`);
  },

  getDecision: (decisionId) => request(`/decisions/${encodeURIComponent(decisionId)}`),

  createDecision: (payload) =>
    request("/decisions", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  approveDecision: (decisionId) =>
    request(`/decisions/${encodeURIComponent(decisionId)}/approve`, {
      method: "POST",
    }),

  rejectDecision: (decisionId) =>
    request(`/decisions/${encodeURIComponent(decisionId)}/reject`, {
      method: "POST",
    }),

  retryHandoff: (decisionId) =>
    request(`/decisions/${encodeURIComponent(decisionId)}/retry-handoff`, {
      method: "POST",
    }),

  getMockConfig: () => request("/mock-n8n/config"),

  updateMockConfig: (patch) =>
    request("/mock-n8n/config", {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
};
