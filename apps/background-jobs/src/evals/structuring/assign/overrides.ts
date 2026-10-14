import type { FeatureVector, ScorerWeights } from "@reintersect/chat-structuring/scorer";
import { Array, Option, Record, Schema } from "effect";

export const WeightGroupSchema = Schema.Literal("card", "inBatch", "new", "smalltalk");

export const WeightOverrideSchema = Schema.Struct({
  group: WeightGroupSchema,
  feature: Schema.String,
  value: Schema.Number,
});

export type WeightGroup = typeof WeightGroupSchema.Type;
export type WeightOverride = typeof WeightOverrideSchema.Type;

const valueIn =
  (overrides: ReadonlyArray<WeightOverride>, group: WeightGroup) =>
  (weight: number, feature: string) =>
    Option.getOrElse(
      Option.map(
        Array.findLast(
          overrides,
          (override) => override.group === group && override.feature === feature,
        ),
        ({ value }) => value,
      ),
      () => weight,
    );

export const applyOverrides = (
  base: ScorerWeights,
  overrides: ReadonlyArray<WeightOverride>,
): ScorerWeights => ({
  card: Record.map(base.card, valueIn(overrides, "card")),
  inBatch: Record.map(base.inBatch, valueIn(overrides, "inBatch")),
  new: Record.map(base.new, valueIn(overrides, "new")),
  smalltalk: Record.map(base.smalltalk, valueIn(overrides, "smalltalk")),
});

const groupDiff =
  (group: WeightGroup) =>
  <K extends string>(before: FeatureVector<K>, after: FeatureVector<K>) =>
    Array.filterMap(Record.toEntries(after), ([feature, value]) =>
      before[feature] === value
        ? Option.none()
        : Option.some({ group, feature, before: before[feature], after: value }),
    );

export const weightDiff = (before: ScorerWeights, after: ScorerWeights) => [
  ...groupDiff("card")(before.card, after.card),
  ...groupDiff("inBatch")(before.inBatch, after.inBatch),
  ...groupDiff("new")(before.new, after.new),
  ...groupDiff("smalltalk")(before.smalltalk, after.smalltalk),
];
