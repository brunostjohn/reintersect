import { Command, FileSystem, Path } from "@effect/platform";
import { Array, Effect, Option, ParseResult, Schema } from "effect";

export const ML_SCORER_DIRECTORY = "../../machine-learning/message-thingey-2000";

const Fraction = Schema.optional(Schema.NullOr(Schema.Number));

const ExactSchema = Schema.Struct({
  precision: Schema.Number,
  recall: Schema.Number,
  f1: Schema.Number,
  matched: Schema.Number,
  gold: Schema.Number,
  predicted: Schema.Number,
});

const SmalltalkSchema = Schema.Struct({
  precision: Fraction,
  recall: Fraction,
  f1: Fraction,
  gold: Schema.Number,
  predicted: Schema.Number,
});

const ResumptionSchema = Schema.Struct({
  messages: Schema.Number,
  prior: Schema.Number,
  accuracy: Fraction,
  predictedNew: Fraction,
});

const RetrievalSchema = Schema.Struct({
  messages: Schema.Number,
  missing: Schema.Number,
  recallAtK: Fraction,
  recallAt6Dormant: Fraction,
  meanK: Fraction,
  dormantCases: Schema.optionalWith(Schema.Number, { default: () => 0 }),
  dormantHits: Schema.optionalWith(Schema.Number, { default: () => 0 }),
  liveResumptions: Schema.optionalWith(Schema.Number, { default: () => 0 }),
});

export const ScoreGroupSchema = Schema.Struct({
  corpus: Schema.String,
  split: Schema.String,
  streams: Schema.Number,
  messages: Schema.Number,
  unassigned: Schema.Number,
  exact: Schema.optional(ExactSchema),
  oneToOne: Fraction,
  vi: Fraction,
  ari: Fraction,
  ami: Fraction,
  shen: Fraction,
  local3: Fraction,
  accuracy: Fraction,
  smalltalk: Schema.optional(SmalltalkSchema),
  resumption: Schema.optional(ResumptionSchema),
  retrieval: Schema.optional(RetrievalSchema),
});

export const ScoreReportSchema = Schema.Struct({
  systems: Schema.Array(Schema.String),
  metrics: Schema.Array(Schema.String),
  groups: Schema.Array(ScoreGroupSchema),
});

export type ScoreGroup = typeof ScoreGroupSchema.Type;
export type ScoreReport = typeof ScoreReportSchema.Type;

export const ALL_GROUP = "all";

export class MlScorerFailedError extends Schema.TaggedError<MlScorerFailedError>()(
  "MlScorerFailedError",
  { system: Schema.String, message: Schema.String },
) {}

export interface ScoredSystem {
  readonly system: string;
  readonly report: ScoreReport;
}

export interface PredictionFile {
  readonly system: string;
  readonly path: string;
}

export interface MlScoreOptions {
  readonly directory: string;
  readonly gold: string;
  readonly retrieval: string;
  readonly predictions: ReadonlyArray<PredictionFile>;
}

const scorerCommand = (options: MlScoreOptions, prediction: PredictionFile) =>
  Command.make(
    "uv",
    "run",
    "--directory",
    options.directory,
    "score",
    "--gold",
    options.gold,
    "--pred",
    prediction.path,
    "--retrieval",
    options.retrieval,
    "--json",
  ).pipe(Command.stderr("inherit"));

export interface MlUnavailable {
  readonly _tag: "Unavailable";
  readonly reason: string;
}

export interface MlScored {
  readonly _tag: "Scored";
  readonly uv: string;
  readonly systems: ReadonlyArray<ScoredSystem>;
}

export type MlScoreOutcome = MlUnavailable | MlScored;

const unavailable = (reason: string) =>
  Effect.succeed<MlScoreOutcome>({ _tag: "Unavailable", reason });

export const scoreWithMl = Effect.fn("evals.structuring.mlScorer")(function* (
  options: MlScoreOptions,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const project = path.join(options.directory, "pyproject.toml");
  const present = yield* fileSystem.exists(project);

  if (!present) return yield* unavailable(`${options.directory} not found`);

  const uv = yield* Command.string(Command.make("uv", "--version")).pipe(
    Effect.map(Option.some),
    Effect.catchTags({
      SystemError: () => Effect.succeed(Option.none<string>()),
      BadArgument: () => Effect.succeed(Option.none<string>()),
    }),
  );

  if (Option.isNone(uv)) return yield* unavailable("uv is not on PATH");

  const scored = yield* Effect.forEach(options.predictions, (prediction) =>
    Command.string(scorerCommand(options, prediction)).pipe(
      Effect.flatMap((output) =>
        Schema.decodeUnknown(Schema.parseJson(ScoreReportSchema))(output.trim()),
      ),
      Effect.catchTags({
        ParseError: (error) =>
          Effect.fail(
            new MlScorerFailedError({
              system: prediction.system,
              message: ParseResult.TreeFormatter.formatErrorSync(error),
            }),
          ),
        SystemError: ({ message }) =>
          Effect.fail(new MlScorerFailedError({ system: prediction.system, message })),
        BadArgument: ({ message }) =>
          Effect.fail(new MlScorerFailedError({ system: prediction.system, message })),
      }),
      Effect.map((report): ScoredSystem => ({ system: prediction.system, report })),
    ),
  );

  const outcome: MlScoreOutcome = { _tag: "Scored", uv: uv.value.trim(), systems: scored };

  return outcome;
});

export const allGroup = (report: ScoreReport) =>
  Array.findFirst(report.groups, ({ corpus }) => corpus === ALL_GROUP);
