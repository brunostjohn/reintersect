import type { DecisionConversation } from "@reintersect/decisions";
import type { DecisionEvalExpectation } from "#evals/decisions/extraction/assertions";
import type { GoldDecisionGraph } from "#evals/decisions/graph/gold";

export interface DecisionEvalFixture {
  readonly name: string;
  readonly conversation: DecisionConversation;
  readonly expectation: DecisionEvalExpectation;
  readonly goldGraph: GoldDecisionGraph | null;
}
