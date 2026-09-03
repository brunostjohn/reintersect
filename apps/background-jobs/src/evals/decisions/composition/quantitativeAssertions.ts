import type { DecidedDecisionExtraction, DecisionComposition } from "@reintersect/decisions";
import { analyzeDecisionCompositionQuantities } from "@reintersect/decisions";
import { compositionAssertion } from "#evals/decisions/composition/assertionSupport";

export const quantitativeAssertions = (
  extraction: DecidedDecisionExtraction,
  composition: DecisionComposition,
) => {
  const diagnostics = analyzeDecisionCompositionQuantities({ composition, extraction });

  return {
    assertions: [
      compositionAssertion(
        "quantitative-contradiction",
        "critical",
        "composition contains no confirmed quantitative grounding errors",
        diagnostics.contradicted === 0,
      ),
    ],
    diagnostics,
  };
};
