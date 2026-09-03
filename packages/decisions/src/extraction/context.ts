import type { PreparedDecisionConversation } from "#conversation/index";
import type { PreparedDecisionExtraction } from "./types";
import { Context } from "effect";
import { buildExtractionConversationProjection } from "./promptProjection";

export class DecisionExtractionContext extends Context.Tag(
  "@reintersect/decisions/DecisionExtractionContext",
)<DecisionExtractionContext, PreparedDecisionExtraction>() {}

export const prepareDecisionExtraction = (prepared: PreparedDecisionConversation) => ({
  ...prepared,
  ...buildExtractionConversationProjection(prepared),
});
