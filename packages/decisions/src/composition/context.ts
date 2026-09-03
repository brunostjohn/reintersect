import type { DecidedDecisionExtraction } from "#schemas";
import type { PreparedDecisionComposition } from "./types";
import { Context, Effect } from "effect";
import { finishChecked } from "#shared/validation";
import { createDecisionGraphIndex } from "./graph";
import { buildCompositionProjection } from "./projection";

export class DecisionCompositionContext extends Context.Tag(
  "@reintersect/decisions/DecisionCompositionContext",
)<DecisionCompositionContext, PreparedDecisionComposition>() {}

export const prepareDecisionComposition = Effect.fn("decision.prepareComposition")(function* (
  extraction: DecidedDecisionExtraction,
) {
  const graph = yield* finishChecked(createDecisionGraphIndex(extraction));

  return {
    extraction,
    graph,
    projection: buildCompositionProjection({ extraction, graph }),
  } satisfies PreparedDecisionComposition;
});
