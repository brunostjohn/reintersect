import type {
  MemoryJudgeMatchSchema,
  MemoryJudgeResponseSchema,
} from "#evals/memory/judge/schemas";
import {
  MEMORY_ENTITY_NAME_MAX_CHARS,
  MEMORY_RELATION_NAME_MAX_CHARS,
  MemoryEntityTypeSchema,
  MemoryKindSchema,
  MemorySalienceSchema,
  MemoryScopeHandleSchema,
  normalizeEntityName,
} from "@reintersect/agent-memory";
import { Array, HashSet, Schema } from "effect";

const GoldIdSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(60));
const GoldTextSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(700));
const GoldEntityNameSchema = Schema.String.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(MEMORY_ENTITY_NAME_MAX_CHARS),
);
const GoldRelationNameSchema = Schema.String.pipe(
  Schema.pattern(/^[a-z0-9]+(?:_[a-z0-9]+)*$/u),
  Schema.maxLength(MEMORY_RELATION_NAME_MAX_CHARS),
);

const MemoryGoldEntitySchema = Schema.Struct({
  name: GoldEntityNameSchema,
  type: MemoryEntityTypeSchema,
});

const MemoryGoldMemorySchema = Schema.Struct({
  id: GoldIdSchema,
  text: GoldTextSchema,
  kind: MemoryKindSchema,
  salience: MemorySalienceSchema,
  scope: MemoryScopeHandleSchema,
  entities: Schema.Array(MemoryGoldEntitySchema),
  supersedes: Schema.NullOr(Schema.String.pipe(Schema.nonEmptyString())),
  required: Schema.Boolean,
});

const MemoryGoldRelationSchema = Schema.Struct({
  id: GoldIdSchema,
  subject: GoldEntityNameSchema,
  relation: GoldRelationNameSchema,
  aliases: Schema.Array(GoldRelationNameSchema),
  object: GoldEntityNameSchema,
  required: Schema.Boolean,
});

export const MemoryEvalGoldSchema = Schema.Struct({
  memories: Schema.Array(MemoryGoldMemorySchema),
  relations: Schema.Array(MemoryGoldRelationSchema),
});

export type MemoryEvalGold = typeof MemoryEvalGoldSchema.Type;
type MemoryGoldMemory = typeof MemoryGoldMemorySchema.Type;
type MemoryGoldEntity = typeof MemoryGoldEntitySchema.Type;

export const requiredGoldMemories = (gold: MemoryEvalGold) =>
  Array.filter(gold.memories, (memory) => memory.required);

export const coreGoldMemories = (gold: MemoryEvalGold) =>
  Array.filter(gold.memories, (memory) => memory.salience === "core");

export const requiredGoldRelations = (gold: MemoryEvalGold) =>
  Array.filter(gold.relations, (relation) => relation.required);

export const goldEntities = (memories: ReadonlyArray<MemoryGoldMemory>) =>
  Array.dedupeWith(
    Array.flatMap(memories, (memory) => memory.entities),
    (left: MemoryGoldEntity, right: MemoryGoldEntity) =>
      normalizeEntityName(left.name) === normalizeEntityName(right.name),
  );

export const requiredGoldEntities = (gold: MemoryEvalGold) =>
  goldEntities(requiredGoldMemories(gold));

export type JudgedMemoryMatch = typeof MemoryJudgeMatchSchema.Type;

export type MemoryJudgeVerdicts = typeof MemoryJudgeResponseSchema.Type;

export interface ScoreMemoryJudgeOptions extends MemoryJudgeVerdicts {
  readonly gold: MemoryEvalGold;
  readonly producedCount: number;
}

const PARTIAL_CREDIT = 0.5;

const countVerdict = <A extends { readonly verdict: string }>(
  values: ReadonlyArray<A>,
  verdict: A["verdict"],
) => Array.filter(values, (value) => value.verdict === verdict).length;

const matchedIndexesOf = (matches: ReadonlyArray<JudgedMemoryMatch>) =>
  Array.flatMap(matches, (match) => (match.producedIndex === null ? [] : [match.producedIndex]));

export const scoreMemoryJudge = ({
  gold,
  producedCount,
  matches,
  extras,
}: ScoreMemoryJudgeOptions) => {
  const requiredIds = HashSet.fromIterable(
    Array.map(requiredGoldMemories(gold), (memory) => memory.id),
  );
  const requiredMatches = Array.filter(matches, (match) => HashSet.has(requiredIds, match.goldId));
  const equivalent = countVerdict(requiredMatches, "equivalent");
  const partial = countVerdict(requiredMatches, "partial");
  const acceptableExtras = countVerdict(extras, "acceptable");
  const matchedProduced = HashSet.size(HashSet.fromIterable(matchedIndexesOf(matches)));
  const requiredCount = HashSet.size(requiredIds);
  const recall = requiredCount === 0 ? 1 : (equivalent + PARTIAL_CREDIT * partial) / requiredCount;
  const precision =
    producedCount === 0 ? 1 : Math.min(1, (matchedProduced + acceptableExtras) / producedCount);

  return {
    requiredGold: requiredCount,
    producedCount,
    equivalent,
    partial,
    missing: countVerdict(requiredMatches, "missing"),
    matchedProduced,
    acceptableExtras,
    noiseExtras: countVerdict(extras, "noise"),
    wrongExtras: countVerdict(extras, "wrong"),
    recall,
    precision,
    f1: recall + precision === 0 ? 0 : (2 * recall * precision) / (recall + precision),
  };
};

export type MemoryJudgeScore = ReturnType<typeof scoreMemoryJudge>;

export const duplicates = (values: ReadonlyArray<string>) =>
  Array.dedupe(
    Array.filter(values, (value, index) => Array.contains(Array.take(values, index), value)),
  );

export const memoryJudgeIssues = ({
  gold,
  producedCount,
  matches,
  extras,
}: ScoreMemoryJudgeOptions) => {
  const goldIds = Array.map(gold.memories, (memory) => memory.id);
  const matchIds = Array.map(matches, (match) => match.goldId);
  const extraIndexes = Array.map(extras, (extra) => extra.producedIndex);
  const matchedIndexes = matchedIndexesOf(matches);
  const inRange = (index: number) => Number.isInteger(index) && index >= 0 && index < producedCount;

  return [
    ...Array.flatMap(goldIds, (id) =>
      Array.contains(matchIds, id) ? [] : [`matches: gold "${id}" has no verdict`],
    ),
    ...Array.map(duplicates(matchIds), (id) => `matches: gold "${id}" appears more than once`),
    ...Array.flatMap(matches, (match) => [
      ...(Array.contains(goldIds, match.goldId)
        ? []
        : [`matches: unknown gold id "${match.goldId}"`]),
      ...((match.verdict === "missing") === (match.producedIndex === null)
        ? []
        : [`matches: gold "${match.goldId}" verdict disagrees with its producedIndex`]),
      ...(match.producedIndex === null || inRange(match.producedIndex)
        ? []
        : [`matches: producedIndex ${match.producedIndex} is outside the produced list`]),
    ]),
    ...Array.flatMap(extras, (extra) => [
      ...(inRange(extra.producedIndex)
        ? []
        : [`extras: producedIndex ${extra.producedIndex} is outside the produced list`]),
      ...(Array.contains(matchedIndexes, extra.producedIndex)
        ? [`extras: produced memory ${extra.producedIndex} is already matched to a gold memory`]
        : []),
    ]),
    ...Array.map(
      duplicates(Array.map(extraIndexes, String)),
      (index) => `extras: produced memory ${index} appears more than once`,
    ),
    ...Array.flatMap(
      Array.makeBy(producedCount, (index) => index),
      (index) =>
        Array.contains(matchedIndexes, index) || Array.contains(extraIndexes, index)
          ? []
          : [`extras: produced memory ${index} is neither matched nor judged as an extra`],
    ),
  ];
};
