import type { DecidedDecisionExtraction } from "@reintersect/decisions";
import type { GoldDecisionGraph, GraphMatchResponse } from "#evals/decisions/graph/gold";
import { Array, pipe } from "effect";
import { scoreGraphIntegrity, summarizeGraphIntegrity } from "#evals/decisions/graph/integrity";
import { scoreDecisionEdges } from "#evals/decisions/graph/scoreEdges";
import {
  accuracy,
  coveredGoldCount,
  matchedPredictedCount,
  type SetScore,
  setScore,
  typeScore,
} from "#evals/decisions/graph/scoreMath";
import { prepareGraphScore } from "#evals/decisions/graph/scorePreparation";

interface ScoreDecisionGraphOptions {
  gold: GoldDecisionGraph;
  predicted: DecidedDecisionExtraction;
  matches: GraphMatchResponse;
}

export const scoreDecisionGraph = ({ gold, predicted, matches }: ScoreDecisionGraphOptions) => {
  const prepared = prepareGraphScore({ gold, predicted, matches });
  const contributorScores = pipe(
    prepared.allPairs,
    Array.filter(
      (pair) => pair.goldContributors.length > 0 || pair.predictedContributors.length > 0,
    ),
    Array.map((pair) => setScore(pair.goldContributors, pair.predictedContributors)),
  );
  const meanContributorScore = (select: (score: SetScore) => number) =>
    contributorScores.length === 0
      ? 1
      : Array.reduce(contributorScores, 0, (sum, score) => sum + select(score)) /
        contributorScores.length;
  const nodeMicroScore = (entries: typeof prepared.sanitized) =>
    typeScore(
      Array.reduce(entries, 0, (count, entry) => count + matchedPredictedCount(entry.matches)),
      Array.reduce(entries, 0, (count, entry) => count + coveredGoldCount(entry.matches)),
      Array.reduce(entries, 0, (count, entry) => count + entry.predicted.length),
      Array.reduce(entries, 0, (count, entry) => count + entry.gold.length),
    );

  return {
    decisionEquivalent: matches.decisionEquivalent,
    integrity: scoreGraphIntegrity({
      decisionEquivalent: matches.decisionEquivalent,
      nodeTypes: Array.map(prepared.sanitized, (entry) => ({
        type: entry.type,
        coveredGold: coveredGoldCount(entry.matches),
        gold: entry.gold.length,
        matchedPredicted: matchedPredictedCount(entry.matches),
        predicted: entry.predicted.length,
      })),
      pairs: prepared.allPairs,
    }),
    nodes: prepared.nodes,
    nodeMicro: nodeMicroScore(prepared.sanitized),
    nodeMicroExcludingEntities: nodeMicroScore(
      Array.filter(prepared.sanitized, (entry) => entry.type !== "entities"),
    ),
    edges: scoreDecisionEdges({
      gold,
      predicted,
      goalKeysByPredictedId: prepared.goalKeysByPredictedId,
      evidenceKeysByPredictedId: prepared.evidenceKeysByPredictedId,
      optionKeysByPredictedId: prepared.optionKeysByPredictedId,
    }),
    sourceF1Mean:
      prepared.allPairs.length === 0
        ? 1
        : Array.reduce(
            prepared.allPairs,
            0,
            (sum, pair) => sum + setScore(pair.goldSources, pair.predictedSources).f1,
          ) / prepared.allPairs.length,
    contributors: {
      pairs: contributorScores.length,
      precision: meanContributorScore((score) => score.precision),
      recall: meanContributorScore((score) => score.recall),
      f1: meanContributorScore((score) => score.f1),
    },
    kindAccuracy: accuracy(
      Array.filter(
        prepared.kindedEvidencePairs,
        ([goldEvidence, predictedEvidence]) => goldEvidence.kind === predictedEvidence.kind,
      ).length,
      prepared.kindedEvidencePairs.length,
    ),
    entityKindAccuracy: accuracy(
      Array.filter(
        prepared.kindedEntityPairs,
        ([goldEntity, predictedEntity]) => goldEntity.kind === predictedEntity.kind,
      ).length,
      prepared.kindedEntityPairs.length,
    ),
  };
};

export type DecisionGraphScore = ReturnType<typeof scoreDecisionGraph>;

export const summarizeGraphScores = (scores: readonly DecisionGraphScore[]) => {
  const meanOf = (select: (score: DecisionGraphScore) => number) =>
    scores.length === 0
      ? 0
      : Array.reduce(scores, 0, (sum, score) => sum + select(score)) / scores.length;

  return {
    integrity: summarizeGraphIntegrity(Array.map(scores, (score) => score.integrity)),
    scoredFixtures: scores.length,
    judgedDecisionAccuracy:
      scores.length === 0
        ? 0
        : Array.filter(scores, (score) => score.decisionEquivalent).length / scores.length,
    meanNodeF1: meanOf((score) => score.nodeMicro.f1),
    meanNodePrecision: meanOf((score) => score.nodeMicro.precision),
    meanNodeRecall: meanOf((score) => score.nodeMicro.recall),
    meanNodePrecisionExcludingEntities: meanOf(
      (score) => score.nodeMicroExcludingEntities.precision,
    ),
    meanNodeRecallExcludingEntities: meanOf((score) => score.nodeMicroExcludingEntities.recall),
    meanEntityPrecision: meanOf((score) => score.nodes.entities.precision),
    meanEntityRecall: meanOf((score) => score.nodes.entities.recall),
    meanDecisionEvidenceEdgeF1: meanOf((score) => score.edges.decisionEvidence.f1),
    meanDecisionGoalEdgeF1: meanOf((score) => score.edges.decisionGoals.f1),
    meanOptionReasonEdgeF1: meanOf((score) => score.edges.optionReasonEvidence.f1),
    meanAlternativeReasonEdgeF1: meanOf((score) => score.edges.alternativeReasonEvidence.f1),
    meanChosenReasonEdgeF1: meanOf((score) => score.edges.chosenReasonEvidence.f1),
    meanSourceF1: meanOf((score) => score.sourceF1Mean),
    meanContributorPrecision: meanOf((score) => score.contributors.precision),
    meanContributorRecall: meanOf((score) => score.contributors.recall),
    meanContributorF1: meanOf((score) => score.contributors.f1),
    meanKindAccuracy: meanOf((score) => score.kindAccuracy.accuracy),
    meanEntityKindAccuracy: meanOf((score) => score.entityKindAccuracy.accuracy),
  };
};
