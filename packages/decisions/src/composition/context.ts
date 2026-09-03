import type { DecidedDecisionExtraction } from "#schemas";
import type { PreparedDecisionComposition } from "./types";
import { Context, Effect } from "effect";
import { createDecisionGraphIndex } from "./graph";
import { buildCompositionProjection } from "./projection";

export class DecisionCompositionContext extends Context.Tag(
  "@reintersect/decisions/DecisionCompositionContext",
)<DecisionCompositionContext, PreparedDecisionComposition>() {}

export const prepareDecisionComposition = Effect.fn("decision.prepareComposition")(
  (extraction: DecidedDecisionExtraction) => {
    const graph = createDecisionGraphIndex(extraction);

    return Effect.succeed({
      extraction,
      graph,
      projection: buildCompositionProjection({ extraction, graph }),
    } satisfies PreparedDecisionComposition);
  },
);
