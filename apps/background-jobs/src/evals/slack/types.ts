import { Schema } from "effect";

export const SlackTitleRunFailureSchema = Schema.Struct({
  fixture: Schema.String,
  run: Schema.Int,
  error: Schema.String,
});

export type SlackTitleRunFailure = typeof SlackTitleRunFailureSchema.Type;

export const TitleVoiceInputSchema = Schema.Struct({
  authorName: Schema.NonEmptyString,
  channelName: Schema.NonEmptyString,
  firstMessage: Schema.NonEmptyString,
  replies: Schema.Array(
    Schema.Struct({ from: Schema.NonEmptyString, byAuthor: Schema.Boolean, text: Schema.String }),
  ),
  voiceSample: Schema.Array(Schema.NonEmptyString),
});

export const SlackTitleFixtureSchema = Schema.Struct({
  description: Schema.String,
  input: TitleVoiceInputSchema,
  referenceTitle: Schema.NonEmptyString,
});

export type SlackTitleFixture = typeof SlackTitleFixtureSchema.Type;

export interface NamedSlackTitleFixture {
  readonly name: string;
  readonly fixture: SlackTitleFixture;
}

export const SlackTitleRunResultSchema = Schema.Struct({
  fixture: Schema.String,
  run: Schema.Int,
  model: Schema.String,
  attempts: Schema.Int,
  firstViolations: Schema.Array(Schema.String),
  candidate: Schema.String,
  accepted: Schema.Boolean,
  durationMs: Schema.Number,
});

export type SlackTitleRunResult = typeof SlackTitleRunResultSchema.Type;

export const SlackTitleRunArtifactSchema = Schema.Struct({
  mode: Schema.Literal("titles-run"),
  createdAt: Schema.String,
  promptVersion: Schema.String,
  runs: Schema.Int,
  results: Schema.Array(SlackTitleRunResultSchema),
  failures: Schema.Array(SlackTitleRunFailureSchema),
});

export type SlackTitleRunArtifact = typeof SlackTitleRunArtifactSchema.Type;

export type SlackTitleCheck =
  | "withinLength"
  | "noTrailingPeriod"
  | "noQuotes"
  | "casingMatches"
  | "passesPostCheck";
