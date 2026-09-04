import type { PreparedDecisionConversation } from "#conversation/types";
import type { DecidedDecisionExtraction, DecisionObjectReference } from "#schemas";
import type { PreparedDecisionComposition } from "./types";
import { Context, HashMap } from "effect";
import { createEntityLookup } from "#conversation/types";
import { createDecisionGraphIndex } from "./graph";
import { buildCompositionProjection } from "./projection";

export class DecisionCompositionContext extends Context.Tag(
  "@reintersect/decisions/DecisionCompositionContext",
)<DecisionCompositionContext, PreparedDecisionComposition>() {}

export const prepareDecisionComposition = (
  extraction: DecidedDecisionExtraction,
  conversation?: PreparedDecisionConversation,
) => {
  const references =
    conversation?.index.references ??
    createEntityLookup<string, DecisionObjectReference>(HashMap.empty(), []);
  const graph = createDecisionGraphIndex(extraction);
  const { handles, projection } = buildCompositionProjection({
    extraction,
    graph,
    conversation,
  });

  return {
    extraction,
    graph,
    handles,
    projection,
    references,
  } satisfies PreparedDecisionComposition;
};
