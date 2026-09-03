import type { DecidedDecisionExtraction } from "#schemas";
import type { PreparedDecisionComposition } from "./types";
import { Context } from "effect";
import { createDecisionGraphIndex } from "./graph";
import { buildCompositionProjection } from "./projection";

export class DecisionCompositionContext extends Context.Tag(
  "@reintersect/decisions/DecisionCompositionContext",
)<DecisionCompositionContext, PreparedDecisionComposition>() {}

export const prepareDecisionComposition = (extraction: DecidedDecisionExtraction) => {
  const graph = createDecisionGraphIndex(extraction);
  const { handles, projection } = buildCompositionProjection({ extraction, graph });

  return {
    extraction,
    graph,
    handles,
    projection,
  } satisfies PreparedDecisionComposition;
};
