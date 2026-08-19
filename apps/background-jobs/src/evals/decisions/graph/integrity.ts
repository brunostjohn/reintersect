import { Array, HashSet, Order, pipe } from "effect";

interface IntegrityPair {
  goldContributors: readonly string[];
  goldSources: readonly string[];
  predictedContributors: readonly string[];
  predictedSources: readonly string[];
}

interface IntegrityNodeType {
  type: string;
  coveredGold: number;
  gold: number;
  matchedPredicted: number;
  predicted: number;
}

interface ScoreGraphIntegrityOptions {
  decisionEquivalent: boolean;
  nodeTypes: readonly IntegrityNodeType[];
  pairs: readonly IntegrityPair[];
}

const addedCount = (gold: readonly string[], predicted: readonly string[]) => {
  const known = HashSet.fromIterable(gold);

  return Array.filter(predicted, (value) => !HashSet.has(known, value)).length;
};

const sumOver = <A>(items: readonly A[], select: (item: A) => number) =>
  Array.reduce(items, 0, (total, item) => total + select(item));

export const scoreGraphIntegrity = ({
  decisionEquivalent,
  nodeTypes,
  pairs,
}: ScoreGraphIntegrityOptions) => {
  const substantiveNodes = Array.filter(nodeTypes, (entry) => entry.type !== "entities");
  const entityNodes = Array.filter(nodeTypes, (entry) => entry.type === "entities");

  const additionalNodes = sumOver(substantiveNodes, (e) => e.predicted - e.matchedPredicted);
  const missedNodes = sumOver(substantiveNodes, (e) => e.gold - e.coveredGold);
  const additionalContributors = sumOver(pairs, (pair) =>
    addedCount(pair.goldContributors, pair.predictedContributors),
  );
  const missedContributors = sumOver(pairs, (pair) =>
    addedCount(pair.predictedContributors, pair.goldContributors),
  );
  const wrongDecision = decisionEquivalent ? 0 : 1;

  return {
    critical: {
      wrongDecision,
      total: wrongDecision,
    },
    coverage: {
      missedNodes,
      missedContributors,
      total: missedNodes + missedContributors,
    },
    enrichment: {
      additionalNodes,
      additionalContributors,
      total: additionalNodes + additionalContributors,
    },
    informational: {
      addedSources: sumOver(pairs, (pair) => addedCount(pair.goldSources, pair.predictedSources)),
      missedSources: sumOver(pairs, (pair) => addedCount(pair.predictedSources, pair.goldSources)),
      additionalEntities: sumOver(entityNodes, (e) => e.predicted - e.matchedPredicted),
    },
  };
};

export type GraphIntegrityScore = ReturnType<typeof scoreGraphIntegrity>;
export type GraphIntegritySummary = ReturnType<typeof summarizeGraphIntegrity>;

export const summarizeGraphIntegrity = (scores: readonly GraphIntegrityScore[]) => {
  const total = (select: (score: GraphIntegrityScore) => number) => sumOver(scores, select);
  const cleanFixtures = Array.filter(scores, (score) => score.critical.total === 0).length;

  return {
    scoredFixtures: scores.length,
    fixturesWithoutCriticalFailure: cleanFixtures,
    criticalFreeRate: scores.length === 0 ? 1 : cleanFixtures / scores.length,
    critical: {
      wrongDecision: total((score) => score.critical.wrongDecision),
      total: total((score) => score.critical.total),
    },
    coverage: {
      missedNodes: total((score) => score.coverage.missedNodes),
      missedContributors: total((score) => score.coverage.missedContributors),
      total: total((score) => score.coverage.total),
    },
    enrichment: {
      additionalNodes: total((score) => score.enrichment.additionalNodes),
      additionalContributors: total((score) => score.enrichment.additionalContributors),
      total: total((score) => score.enrichment.total),
    },
    informational: {
      addedSources: total((score) => score.informational.addedSources),
      missedSources: total((score) => score.informational.missedSources),
      additionalEntities: total((score) => score.informational.additionalEntities),
    },
    worstFixtureCriticalCount: pipe(
      Array.map(scores, (score) => score.critical.total),
      Array.match({ onEmpty: () => 0, onNonEmpty: (counts) => Array.max(counts, Order.number) }),
    ),
  };
};
