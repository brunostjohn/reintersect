import type { DecisionEvidenceRef } from "./schemas";
import { DecisionRefKeySchema } from "./types";

export const decisionEvidenceRefKey = (reference: DecisionEvidenceRef) =>
  DecisionRefKeySchema.make(`${reference.type}:${reference.id}`);
