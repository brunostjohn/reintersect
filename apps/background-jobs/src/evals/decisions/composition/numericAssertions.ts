import type { DecidedDecisionExtraction, DecisionComposition } from "@reintersect/decisions";
import { Array, HashMap, HashSet, pipe } from "effect";
import {
  citedSegments,
  compositionAssertion,
  compositionSections,
  evidenceRefKey,
  quantitativeFacts,
  quantitativeFactsMatch,
  statementNodes,
} from "#evals/decisions/composition/assertionSupport";

export const numericAssertions = (
  extraction: DecidedDecisionExtraction,
  composition: DecisionComposition,
) => {
  const sections = compositionSections(composition);
  const nodes = statementNodes(extraction);
  const byReference = HashMap.fromIterable(
    Array.map(nodes, (node) => [evidenceRefKey(node), node] as const),
  );
  const segmentAssertions = pipe(
    sections,
    Array.flatMap((section) => section.textSegments),
    Array.flatMap((segment) => {
      const supportedFacts = pipe(
        segment.evidence,
        Array.filterMap((reference) => HashMap.get(byReference, evidenceRefKey(reference))),
        Array.flatMap((node) => quantitativeFacts(node.statement)),
      );

      return Array.map(quantitativeFacts(segment.text), (fact) =>
        compositionAssertion(
          "unsupported-number",
          "critical",
          `${segment.section} supports quantitative claim: ${fact.claim}`,
          Array.some(supportedFacts, (supported) => quantitativeFactsMatch(fact, supported)),
        ),
      );
    }),
  );
  const basisEvidenceIds = HashSet.fromIterable(extraction.decision.evidenceIds);
  const requiredEvidenceAssertions = pipe(
    extraction.evidence,
    Array.filter((node) => HashSet.has(basisEvidenceIds, node.id)),
    Array.flatMap((node) => {
      const reference = { type: "evidence" as const, id: node.id };
      const citedFacts = pipe(
        citedSegments(sections, reference),
        Array.flatMap((segment) => quantitativeFacts(segment.text)),
      );

      return Array.map(quantitativeFacts(node.statement), (fact) =>
        compositionAssertion(
          "unsupported-number",
          "critical",
          `basis evidence ${node.id} preserves quantitative claim: ${fact.claim}`,
          Array.some(citedFacts, (cited) => quantitativeFactsMatch(fact, cited)),
        ),
      );
    }),
  );
  const titleFacts = quantitativeFacts(composition.title);
  const decisionFacts = quantitativeFacts(extraction.decision.statement);
  const titleNumericAssertions = Array.map(titleFacts, (fact) =>
    compositionAssertion(
      "unsupported-number",
      "critical",
      `title supports quantitative claim: ${fact.claim}`,
      Array.some(decisionFacts, (decision) => quantitativeFactsMatch(fact, decision)),
    ),
  );

  return [...segmentAssertions, ...requiredEvidenceAssertions, ...titleNumericAssertions];
};
