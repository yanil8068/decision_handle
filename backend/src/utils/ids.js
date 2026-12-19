import crypto from "node:crypto";

function generateId(prefix) {
  return `${prefix}_${crypto.randomBytes(8).toString("hex")}`;
}

export const generateDecisionId = () => generateId("DEC");
export const generateActionId = () => generateId("ACT");
export const generateTrackingId = () => generateId("TRK");
export const generateWorkflowExecutionId = () => generateId("WFE");
