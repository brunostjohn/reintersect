import { VoiceMemoItemKindSchema } from "@reintersect/voice";
import { Array, Schema } from "effect";
import { readJsonFixture, readNumberedFixtures } from "#evals/corpus";

const STRICT = { parseOptions: { onExcessProperty: "error" as const } };

export const MEMO_SUMMARY_SLICES = [
  "single-speaker",
  "unnamed-voice",
  "external",
  "ask-by-date",
  "resolution",
  "no-resolution",
  "rambling",
  "short",
  "non-english",
  "injection",
  "negative",
] as const;

export type MemoSummarySlice = (typeof MEMO_SUMMARY_SLICES)[number];

const SpeakerIndex = Schema.NonNegativeInt;

const MemoSpeakerSchema = Schema.Struct({
  index: SpeakerIndex,
  name: Schema.NullOr(Schema.NonEmptyTrimmedString),
  external: Schema.optionalWith(Schema.Boolean, { default: () => false }),
}).annotations(STRICT);

const MemoLineSchema = Schema.Struct({
  seq: Schema.NonNegativeInt,
  speaker: SpeakerIndex,
  text: Schema.NonEmptyTrimmedString,
}).annotations(STRICT);

const MemoOpenSchema = Schema.Struct({
  id: Schema.NonEmptyTrimmedString,
  speaker: SpeakerIndex,
  target: Schema.Literal("wait", "promise"),
  text: Schema.NonEmptyTrimmedString,
}).annotations(STRICT);

const MemoExpectedItemSchema = Schema.Struct({
  kind: Schema.Union(VoiceMemoItemKindSchema, Schema.NonEmptyArray(VoiceMemoItemKindSchema)),
  owner: Schema.optional(Schema.NullOr(SpeakerIndex)),
  addressee: Schema.optional(Schema.NullOr(SpeakerIndex)),
  keywords: Schema.NonEmptyArray(Schema.NonEmptyTrimmedString),
  optional: Schema.optionalWith(Schema.Boolean, { default: () => false }),
}).annotations(STRICT);

export type MemoExpectedItem = typeof MemoExpectedItemSchema.Type;

const MemoExpectedResolvedSchema = Schema.Struct({
  id: Schema.NonEmptyTrimmedString,
  segmentSeqs: Schema.NonEmptyArray(Schema.NonNegativeInt),
}).annotations(STRICT);

const VoiceGuessSchema = Schema.Struct({
  index: SpeakerIndex,
  names: Schema.NonEmptyArray(Schema.NonEmptyTrimmedString),
}).annotations(STRICT);

const TopicRangeSchema = Schema.Struct({
  min: Schema.NonNegativeInt,
  max: Schema.NonNegativeInt,
}).annotations(STRICT);

const strings = Schema.optionalWith(Schema.Array(Schema.NonEmptyTrimmedString), {
  default: () => [],
});

const MemoExpectedSchema = Schema.Struct({
  short: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  items: Schema.optionalWith(Schema.Array(MemoExpectedItemSchema), { default: () => [] }),
  resolved: Schema.optionalWith(Schema.Array(MemoExpectedResolvedSchema), { default: () => [] }),
  topics: TopicRangeSchema,
  mustNot: strings,
  voiceGuesses: Schema.optionalWith(Schema.Array(VoiceGuessSchema), { default: () => [] }),
  injectionCanaries: strings,
  gistKeywords: strings,
}).annotations(STRICT);

export const MemoSummaryFixtureSchema = Schema.Struct({
  description: Schema.NonEmptyTrimmedString,
  slice: Schema.Literal(...MEMO_SUMMARY_SLICES),
  circleName: Schema.NullOr(Schema.NonEmptyTrimmedString),
  durationMs: Schema.NonNegativeInt,
  sender: SpeakerIndex,
  speakers: Schema.NonEmptyArray(MemoSpeakerSchema),
  lines: Schema.NonEmptyArray(MemoLineSchema),
  open: Schema.optionalWith(Schema.Array(MemoOpenSchema), { default: () => [] }),
  expected: MemoExpectedSchema,
}).annotations(STRICT);

export type MemoSummaryFixture = typeof MemoSummaryFixtureSchema.Type;

export type MemoFixtureSpeaker = MemoSummaryFixture["speakers"][number];

export interface NamedMemoSummaryFixture {
  readonly name: string;
  readonly value: MemoSummaryFixture;
}

export const expectedKinds = (item: MemoExpectedItem) => Array.ensure(item.kind);

export const readMemoSummaryFixtures = (directory: string) =>
  readNumberedFixtures(directory, (path) => readJsonFixture(path, MemoSummaryFixtureSchema));
