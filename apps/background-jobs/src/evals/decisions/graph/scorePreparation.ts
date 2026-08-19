import type { DecidedDecisionExtraction } from "@reintersect/decisions";
import type {
  GoldDecisionGraph,
  GraphMatchResponse,
  GraphNodeMatch,
} from "#evals/decisions/graph/gold";
import type { GraphTypeScore } from "#evals/decisions/graph/scoreMath";
import { Array, HashMap, HashSet, Option, pipe } from "effect";
import {
  coveredGoldCount,
  matchedPredictedCount,
  typeScore,
} from "#evals/decisions/graph/scoreMath";

interface GoldNodeLike {
  key: string;
  sourceMessageIds?: readonly string[];
  ownershipSourceMessageIds?: readonly string[];
  contributorMemberIds?: readonly string[];
}

interface PredictedNodeLike {
  id: string;
  sourceMessageIds?: readonly string[];
  ownershipSourceMessageIds?: readonly string[];
  contributors?: readonly { readonly memberId: string }[];
}

interface NodeTypeEntry {
  type: keyof Omit<GraphMatchResponse, "decisionEquivalent">;
  gold: readonly GoldNodeLike[];
  predicted: readonly PredictedNodeLike[];
}

export interface MatchedPair {
  goldSources: readonly string[];
  predictedSources: readonly string[];
  goldContributors: readonly string[];
  predictedContributors: readonly string[];
}

interface PrepareGraphScoreOptions {
  gold: GoldDecisionGraph;
  predicted: DecidedDecisionExtraction;
  matches: GraphMatchResponse;
}

const sanitizeMatches = (
  matches: readonly GraphNodeMatch[],
  goldKeys: HashSet.HashSet<string>,
  predictedIds: HashSet.HashSet<string>,
) =>
  pipe(
    matches,
    Array.filter(
      (match) =>
        HashSet.has(goldKeys, match.goldKey) && HashSet.has(predictedIds, match.predictedId),
    ),
    Array.dedupeWith(
      (left, right) => left.goldKey === right.goldKey && left.predictedId === right.predictedId,
    ),
  );

const citedMessageIds = <A extends { sources: readonly { readonly messageId: string }[] }>(
  node: A,
) => ({ ...node, sourceMessageIds: Array.map(node.sources, (source) => source.messageId) });

export const prepareGraphScore = ({ gold, predicted, matches }: PrepareGraphScoreOptions) => {
  const nodeTypes: readonly NodeTypeEntry[] = [
    {
      type: "goals",
      gold: gold.goals,
      predicted: Array.map(predicted.goals, citedMessageIds),
    },
    {
      type: "entities",
      gold: gold.entities,
      predicted: Array.map(predicted.entities, citedMessageIds),
    },
    {
      type: "evidence",
      gold: gold.evidence,
      predicted: Array.map(predicted.evidence, citedMessageIds),
    },
    {
      type: "options",
      gold: gold.options,
      predicted: Array.map(predicted.options, citedMessageIds),
    },
    {
      type: "actionItems",
      gold: gold.actionItems,
      predicted: Array.map(predicted.actionItems, (item) => ({
        ...item,
        ownershipSourceMessageIds: Array.map(item.ownershipSources, (source) => source.messageId),
      })),
    },
    {
      type: "reviewTriggers",
      gold: gold.reviewTriggers,
      predicted: Array.map(predicted.reviewTriggers, citedMessageIds),
    },
    {
      type: "unresolvedQuestions",
      gold: gold.unresolvedQuestions,
      predicted: Array.map(predicted.unresolvedQuestions, citedMessageIds),
    },
  ];
  const sanitized = Array.map(nodeTypes, (entry) => ({
    ...entry,
    matches: sanitizeMatches(
      matches[entry.type],
      HashSet.fromIterable(Array.map(entry.gold, (node) => node.key)),
      HashSet.fromIterable(Array.map(entry.predicted, (node) => node.id)),
    ),
  }));
  const nodes = Object.fromEntries(
    Array.map(sanitized, (entry) => [
      entry.type,
      typeScore(
        matchedPredictedCount(entry.matches),
        coveredGoldCount(entry.matches),
        entry.predicted.length,
        entry.gold.length,
      ),
    ]),
  ) as Record<(typeof nodeTypes)[number]["type"], GraphTypeScore>;
  const goldKeysByPredictedId = (type: NodeTypeEntry["type"]) =>
    pipe(
      sanitized,
      Array.findFirst((entry) => entry.type === type),
      Option.map((entry) => entry.matches),
      Option.getOrElse(() => Array.empty<GraphNodeMatch>()),
      Array.reduce(HashMap.empty<string, HashSet.HashSet<string>>(), (index, match) =>
        HashMap.set(
          index,
          match.predictedId,
          pipe(
            HashMap.get(index, match.predictedId),
            Option.getOrElse(() => HashSet.empty<string>()),
            HashSet.add(match.goldKey),
          ),
        ),
      ),
    );

  const matchedPairs = pipe(
    sanitized,
    Array.flatMap((entry) =>
      Array.filterMap(entry.matches, (match) =>
        Option.all([
          Array.findFirst(entry.gold, (node) => node.key === match.goldKey),
          Array.findFirst(entry.predicted, (node) => node.id === match.predictedId),
        ]).pipe(
          Option.map(
            ([goldNode, predictedNode]): MatchedPair => ({
              goldSources:
                goldNode.ownershipSourceMessageIds ??
                goldNode.sourceMessageIds ??
                Array.empty<string>(),
              predictedSources:
                predictedNode.ownershipSourceMessageIds ??
                predictedNode.sourceMessageIds ??
                Array.empty<string>(),
              goldContributors: goldNode.contributorMemberIds ?? Array.empty<string>(),
              predictedContributors: Array.map(
                predictedNode.contributors ?? [],
                (contributor) => contributor.memberId,
              ),
            }),
          ),
        ),
      ),
    ),
  );
  const decisionPair: readonly MatchedPair[] = matches.decisionEquivalent
    ? [
        {
          goldSources: gold.decision.sourceMessageIds,
          predictedSources: citedMessageIds(predicted.decision).sourceMessageIds,
          goldContributors: gold.decision.contributorMemberIds,
          predictedContributors: Array.map(
            predicted.decision.contributors,
            (contributor) => contributor.memberId,
          ),
        },
      ]
    : [];
  const allPairs = [...decisionPair, ...matchedPairs];

  const goldEvidenceByKey = HashMap.fromIterable(
    Array.map(gold.evidence, (item) => [item.key, item] as const),
  );
  const kindedEvidencePairs = pipe(
    sanitized,
    Array.findFirst((entry) => entry.type === "evidence"),
    Option.map((entry) => entry.matches),
    Option.getOrElse(() => Array.empty<GraphNodeMatch>()),
    Array.filterMap((match) =>
      Option.all([
        HashMap.get(goldEvidenceByKey, match.goldKey),
        Array.findFirst(predicted.evidence, (item) => item.id === match.predictedId),
      ]),
    ),
    Array.filter(([goldEvidence]) => goldEvidence.kind !== null),
  );
  const goldEntitiesByKey = HashMap.fromIterable(
    Array.map(gold.entities, (entity) => [entity.key, entity] as const),
  );
  const kindedEntityPairs = pipe(
    sanitized,
    Array.findFirst((entry) => entry.type === "entities"),
    Option.map((entry) => entry.matches),
    Option.getOrElse(() => Array.empty<GraphNodeMatch>()),
    Array.filterMap((match) =>
      Option.all([
        HashMap.get(goldEntitiesByKey, match.goldKey),
        Array.findFirst(predicted.entities, (entity) => entity.id === match.predictedId),
      ]),
    ),
    Array.filter(([goldEntity]) => goldEntity.kind !== null),
  );

  return {
    sanitized,
    nodes,
    allPairs,
    kindedEvidencePairs,
    kindedEntityPairs,
    goalKeysByPredictedId: goldKeysByPredictedId("goals"),
    evidenceKeysByPredictedId: goldKeysByPredictedId("evidence"),
    optionKeysByPredictedId: goldKeysByPredictedId("options"),
  };
};

export type PreparedGraphScore = ReturnType<typeof prepareGraphScore>;
