import type { DecidedDecisionExtraction } from "#schemas";
import type { Checked, DecisionValidationIssue, DecisionValidationPath } from "#shared/types";
import type { DecisionGraphIndex, DecisionGraphNode, DecisionRefKey } from "./types";
import { Array, Either, HashMap, HashSet, Option } from "effect";
import { createEntityLookup } from "#conversation/types";
import { checked, makeDecisionValidationIssue } from "#shared/validation";
import { decisionEvidenceRefKey } from "./evidenceReference";

interface GraphNodeCandidate {
  readonly node: DecisionGraphNode;
  readonly path: DecisionValidationPath;
}

interface IndexedGraphNode {
  readonly key: DecisionRefKey;
  readonly node: DecisionGraphNode;
}

type IndexedGraphNodeResult = Either.Either<IndexedGraphNode, DecisionValidationIssue>;

const nodeCandidate = (
  node: DecisionGraphNode,
  path: DecisionValidationPath,
): GraphNodeCandidate => ({ node, path });

interface GraphNodeCollection {
  readonly collection: string;
  readonly nodes: readonly DecisionGraphNode[];
}

const graphNodeCandidates = (extraction: DecidedDecisionExtraction) => {
  const collections = [
    {
      collection: "goals",
      nodes: Array.map(extraction.goals, (value) => ({
        id: value.id,
        type: "goal" as const,
        value,
      })),
    },
    {
      collection: "evidence",
      nodes: Array.map(extraction.evidence, (value) => ({
        id: value.id,
        type: "evidence" as const,
        value,
      })),
    },
    {
      collection: "options",
      nodes: Array.map(extraction.options, (value) => ({
        id: value.id,
        type: "option" as const,
        value,
      })),
    },
    {
      collection: "unresolvedQuestions",
      nodes: Array.map(extraction.unresolvedQuestions, (value) => ({
        id: value.id,
        type: "unresolved_question" as const,
        value,
      })),
    },
  ] satisfies readonly GraphNodeCollection[];

  return [
    nodeCandidate(
      {
        id: extraction.decision.id,
        type: "decision",
        value: extraction.decision,
      },
      ["decision", "id"],
    ),
    ...Array.flatMap(collections, ({ collection, nodes }) =>
      Array.map(nodes, (node, index) => nodeCandidate(node, [collection, index, "id"])),
    ),
  ] satisfies readonly GraphNodeCandidate[];
};

const duplicateNodeIssue = (item: GraphNodeCandidate) =>
  makeDecisionValidationIssue({
    code: "duplicate_id",
    path: item.path,
    message: "Graph node references must be unique",
  });

const indexGraphNodeCandidates = (
  candidates: readonly GraphNodeCandidate[],
): Checked<readonly IndexedGraphNode[]> => {
  const [, results] = Array.mapAccum(
    candidates,
    HashSet.empty<DecisionRefKey>(),
    (seen, item): readonly [HashSet.HashSet<DecisionRefKey>, IndexedGraphNodeResult] => {
      const key = decisionEvidenceRefKey(item.node);
      const result = HashSet.has(seen, key)
        ? Either.left(duplicateNodeIssue(item))
        : Either.right({ key, node: item.node });

      return [HashSet.add(seen, key), result];
    },
  );

  return checked(
    Array.filterMap(results, Either.getRight),
    Array.filterMap(results, Either.getLeft),
  );
};

export const createDecisionGraphIndex = (
  extraction: DecidedDecisionExtraction,
): Checked<DecisionGraphIndex> => {
  const indexed = indexGraphNodeCandidates(graphNodeCandidates(extraction));
  const nodes = Array.map(indexed.value, (item) => item.node);
  const byKey = HashMap.fromIterable(
    Array.map(indexed.value, (item) => [item.key, item.node] as const),
  );
  const ids = HashSet.fromIterable(Array.map(nodes, (node) => node.id));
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

  return checked(
    {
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
      hasNodeId: (id) => HashSet.has(ids, id),
      hasContributor: (memberId) => HashSet.has(contributorIds, memberId),
    },
    indexed.issues,
  );
};
