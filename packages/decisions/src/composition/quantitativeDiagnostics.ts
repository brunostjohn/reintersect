import type {
  DecidedDecisionExtraction,
  DecisionCompositionWire,
  DecisionEvidenceRef,
} from "#schemas";
import type {
  DecisionCompositionQuantitativeDiagnostics,
  QuantitativeClaimStatus,
  QuantitativeFact,
} from "./types";
import { Array, HashMap, HashSet } from "effect";
import { decisionEvidenceRefKey } from "./evidenceReference";
import {
  quantitativeFactContextsOverlap,
  quantitativeFacts,
  quantitativeFactUnitsComparable,
  quantitativeFactValuesMatch,
} from "./quantitativeFacts";

interface ClassifyFactOptions {
  readonly cited: readonly QuantitativeFact[];
  readonly fact: QuantitativeFact;
  readonly grounded: readonly QuantitativeFact[];
}

const classifyFact = ({ cited, fact, grounded }: ClassifyFactOptions): QuantitativeClaimStatus => {
  const matchesFact = (source: QuantitativeFact) =>
    source.unit === fact.unit &&
    quantitativeFactValuesMatch(fact, source) &&
    quantitativeFactContextsOverlap(fact, source);
  const citedMatch = Array.some(cited, matchesFact);

  if (citedMatch) return "supported";

  const groundedMatch = Array.some(grounded, matchesFact);
  if (groundedMatch || cited.length === 0 || fact.unit === null) return "inconclusive";

  const contextual = Array.filter(
    cited,
    (source) =>
      quantitativeFactUnitsComparable(fact, source) &&
      quantitativeFactContextsOverlap(fact, source),
  );

  const contextualValues = HashSet.fromIterable(Array.map(contextual, (source) => source.value));
  if (HashSet.size(contextualValues) === 1) return "contradicted";

  return "inconclusive";
};

interface AnalyzeDecisionCompositionQuantitiesOptions {
  readonly composition: DecisionCompositionWire;
  readonly extraction: DecidedDecisionExtraction;
}

interface StatementNode {
  readonly id: string;
  readonly statement: string;
  readonly type: DecisionEvidenceRef["type"];
}

export const analyzeDecisionCompositionQuantities = ({
  composition,
  extraction,
}: AnalyzeDecisionCompositionQuantitiesOptions) => {
  const nodes: readonly StatementNode[] = [
    { type: "decision", id: extraction.decision.id, statement: extraction.decision.statement },
    ...Array.map(extraction.goals, (node) => ({ type: "goal" as const, ...node })),
    ...Array.map(extraction.evidence, (node) => ({ type: "evidence" as const, ...node })),
    ...Array.map(extraction.options, (node) => ({ type: "option" as const, ...node })),
    ...Array.map(extraction.unresolvedQuestions, (node) => ({
      type: "unresolved_question" as const,
      ...node,
    })),
  ];
  const byReference = HashMap.fromIterable(
    Array.map(nodes, (node) => [decisionEvidenceRefKey(node), node.statement] as const),
  );
  const groundedFacts = Array.flatMap(nodes, (node) => quantitativeFacts(node.statement));
  const segmentStatuses = (segments: typeof composition.summary) =>
    Array.flatMap(segments, (segment) => {
      if (segment.type === "member") return [];

      const sourceStatements = Array.filterMap(segment.evidence, (reference) =>
        HashMap.get(byReference, decisionEvidenceRefKey(reference)),
      );
      const citedFacts = Array.flatMap(sourceStatements, quantitativeFacts);

      return Array.map(quantitativeFacts(segment.text), (fact) =>
        classifyFact({ cited: citedFacts, fact, grounded: groundedFacts }),
      );
    });
  const titleFacts = quantitativeFacts(composition.title);
  const titleSources = quantitativeFacts(extraction.decision.statement);
  const statuses = [
    ...Array.map(titleFacts, (fact) =>
      classifyFact({ cited: titleSources, fact, grounded: groundedFacts }),
    ),
    ...segmentStatuses(composition.summary),
    ...Array.flatMap(composition.context, (section) => segmentStatuses(section.content)),
  ];

  return {
    claims: statuses.length,
    supported: Array.filter(statuses, (status) => status === "supported").length,
    contradicted: Array.filter(statuses, (status) => status === "contradicted").length,
    inconclusive: Array.filter(statuses, (status) => status === "inconclusive").length,
  } satisfies DecisionCompositionQuantitativeDiagnostics;
};
