import type { DecisionEvidenceRef } from "./schemas";

export const decisionEvidenceRefKey = (reference: DecisionEvidenceRef) =>
  `${reference.type}:${reference.id}` as const;
