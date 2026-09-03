import type { DecidedDecisionExtraction } from "#schemas";
import type { DecisionGraphIndex, DecisionGraphNode } from "./types";
import { Array, HashMap, HashSet, Option } from "effect";
import { createEntityLookup } from "#conversation/types";
import { decisionEvidenceRefKey } from "./evidenceReference";

const graphNodes = (extraction: DecidedDecisionExtraction) =>
  Array.flatten([
    [
      {
        id: extraction.decision.id,
        type: "decision" as const,
        value: extraction.decision,
      },
    ],
    Array.map(extraction.goals, (value) => ({ id: value.id, type: "goal" as const, value })),
    Array.map(extraction.evidence, (value) => ({
      id: value.id,
      type: "evidence" as const,
      value,
    })),
    Array.map(extraction.options, (value) => ({ id: value.id, type: "option" as const, value })),
    Array.map(extraction.unresolvedQuestions, (value) => ({
      id: value.id,
      type: "unresolved_question" as const,
      value,
    })),
  ] satisfies readonly (readonly DecisionGraphNode[])[]);

export const createDecisionGraphIndex = (
  extraction: DecidedDecisionExtraction,
): DecisionGraphIndex => {
  const nodes = graphNodes(extraction);
  const byKey = HashMap.fromIterable(
    Array.map(nodes, (node) => [decisionEvidenceRefKey(node), node] as const),
  );
  const memberMap = HashMap.fromIterable(
    Array.map(extraction.members, (member) => [member.memberId, member] as const),
  );
  const goals = Array.filterMap(nodes, (node) =>
    node.type === "goal" ? Option.some(node.value) : Option.none(),
  );
  const evidence = Array.filterMap(nodes, (node) =>
    node.type === "evidence" ? Option.some(node.value) : Option.none(),
  );
  const contributorIds = HashSet.fromIterable(
    Array.flatMap(nodes, (node) =>
      Array.map(node.value.contributors, (contributor) => contributor.memberId),
    ),
  );

  return {
    nodes: createEntityLookup(byKey, nodes),
    members: createEntityLookup(memberMap, extraction.members),
    goals: createEntityLookup(
      HashMap.fromIterable(Array.map(goals, (goal) => [goal.id, goal] as const)),
      goals,
    ),
    evidence: createEntityLookup(
      HashMap.fromIterable(Array.map(evidence, (item) => [item.id, item] as const)),
      evidence,
    ),
    hasContributor: (memberId) => HashSet.has(contributorIds, memberId),
  };
};
