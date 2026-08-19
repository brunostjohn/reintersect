import type { DecidedDecisionExtraction } from "@reintersect/decisions";
import { DecisionExtractionSchema } from "@reintersect/decisions";
import { Array, Option, Schema } from "effect";
import {
  type GoldDecisionGraph,
  type GraphMatchResponse,
  GraphMatchResponseSchema,
} from "#evals/decisions/graph/gold";

export const graphNodeTypes = [
  "goals",
  "entities",
  "evidence",
  "options",
  "actionItems",
  "reviewTriggers",
  "unresolvedQuestions",
] as const;

type GraphNodeType = (typeof graphNodeTypes)[number];

export const StoredExtractionResultSchema = Schema.Struct({
  fixture: Schema.String,
  status: Schema.Literal("completed", "invalid", "failed"),
  model: Schema.optional(Schema.String),
  reasoningEffort: Schema.optional(Schema.String),
  extraction: Schema.optional(DecisionExtractionSchema),
});

export const StoredExtractionRunSchema = Schema.Struct({
  profile: Schema.optional(Schema.String),
  selectedFixtureNames: Schema.optional(Schema.Array(Schema.String)),
  extractionPromptVersion: Schema.optional(Schema.String),
  extractionModel: Schema.optional(Schema.String),
  extractionReasoningEffort: Schema.optional(Schema.String),
  summary: Schema.optional(
    Schema.Struct({
      extractionPromptVersion: Schema.optional(Schema.String),
      extractionModel: Schema.optional(Schema.String),
      extractionReasoningEffort: Schema.optional(Schema.String),
    }),
  ),
  results: Schema.Array(StoredExtractionResultSchema),
});

export const StoredRejudgeResultSchema = Schema.Struct({
  fixture: Schema.String,
  status: Schema.Literal("scored", "judgeFailed"),
  judgeModel: Schema.optional(Schema.String),
  judgePromptVersion: Schema.optional(Schema.String),
  judgeReasoningEffort: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
  matches: Schema.optional(GraphMatchResponseSchema),
});

export const StoredRejudgeSchema = Schema.Struct({
  summary: Schema.optional(
    Schema.Struct({
      judgeModel: Schema.optional(Schema.NullOr(Schema.String)),
      judgePromptVersion: Schema.optional(Schema.String),
      judgeReasoningEffort: Schema.optional(Schema.NullOr(Schema.String)),
      runPath: Schema.optional(Schema.String),
    }),
  ),
  results: Schema.Array(StoredRejudgeResultSchema),
});

export type StoredExtractionResult = typeof StoredExtractionResultSchema.Type;
export type StoredRejudgeResult = typeof StoredRejudgeResultSchema.Type;
export type StoredScoredRejudgeResult = Omit<StoredRejudgeResult, "status"> & {
  readonly status: "scored";
};

interface GraphNodeReference {
  readonly key: string;
}

interface PredictedNodeReference {
  readonly id: string;
}

interface GraphNodeCollection {
  readonly gold: readonly GraphNodeReference[];
  readonly predicted: readonly PredictedNodeReference[];
}

const graphNodeCollections = (
  gold: GoldDecisionGraph,
  predicted: DecidedDecisionExtraction,
): Record<GraphNodeType, GraphNodeCollection> => ({
  goals: { gold: gold.goals, predicted: predicted.goals },
  entities: { gold: gold.entities, predicted: predicted.entities },
  evidence: { gold: gold.evidence, predicted: predicted.evidence },
  options: { gold: gold.options, predicted: predicted.options },
  actionItems: { gold: gold.actionItems, predicted: predicted.actionItems },
  reviewTriggers: { gold: gold.reviewTriggers, predicted: predicted.reviewTriggers },
  unresolvedQuestions: {
    gold: gold.unresolvedQuestions,
    predicted: predicted.unresolvedQuestions,
  },
});

const duplicateValues = (values: readonly string[]) =>
  Array.filter(values, (value, index) =>
    Array.some(
      values,
      (candidate, candidateIndex) => candidateIndex < index && candidate === value,
    ),
  );

export const validateStoredGraphMatches = ({
  gold,
  predicted,
  matches,
}: {
  readonly gold: GoldDecisionGraph;
  readonly predicted: DecidedDecisionExtraction;
  readonly matches: GraphMatchResponse;
}) => {
  const collections = graphNodeCollections(gold, predicted);

  return Array.flatMap(graphNodeTypes, (type) => {
    const collection = collections[type];
    const goldKeys = Array.map(collection.gold, (node) => node.key);
    const predictedIds = Array.map(collection.predicted, (node) => node.id);
    const duplicateGoldKeys = duplicateValues(goldKeys);
    const duplicatePredictedIds = duplicateValues(predictedIds);
    const typeMatches = matches[type];
    const duplicatePairs = Array.filter(typeMatches, (match, index) =>
      Array.some(
        typeMatches,
        (candidate, candidateIndex) =>
          candidateIndex < index &&
          candidate.goldKey === match.goldKey &&
          candidate.predictedId === match.predictedId,
      ),
    );

    return [
      ...Array.map(duplicateGoldKeys, (key) => `${type}: duplicate gold key "${key}"`),
      ...Array.map(duplicatePredictedIds, (id) => `${type}: duplicate predicted id "${id}"`),
      ...Array.flatMap(typeMatches, (match) => [
        ...(Array.some(goldKeys, (key) => key === match.goldKey)
          ? []
          : [`${type}: unknown gold key "${match.goldKey}"`]),
        ...(Array.some(predictedIds, (id) => id === match.predictedId)
          ? []
          : [`${type}: unknown predicted id "${match.predictedId}"`]),
      ]),
      ...Array.map(
        duplicatePairs,
        (match) => `${type}: duplicate match "${match.goldKey}" -> "${match.predictedId}"`,
      ),
    ];
  });
};

export const findStoredResult = <A extends { readonly fixture: string }>(
  results: readonly A[],
  fixture: string,
) => Array.findFirst(results, (result) => result.fixture === fixture);

export const duplicateFixtures = <A extends { readonly fixture: string }>(results: readonly A[]) =>
  Array.filter(results, (result, index) =>
    Array.some(
      results,
      (candidate, candidateIndex) => candidateIndex < index && candidate.fixture === result.fixture,
    ),
  );

export const firstDefined = (values: readonly (string | null | undefined)[]) =>
  Option.getOrNull(
    Array.findFirst(values, (value): value is string => value !== null && value !== undefined),
  );
