import type { MemoCase, MemoSummaryAttempt, MemoSummaryRescoreOptions } from "./types.ts";
import { FileSystem, Path } from "@effect/platform";
import { MEMO_SUMMARY_PROMPT_VERSION, VoiceMemoSummaryAnswerSchema } from "@reintersect/voice";
import { Array, Clock, Console, Effect, HashMap, Option, Schema } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { MemoryEvalUsageSchema } from "#evals/memory/runs/usage";
import { readMemoSummaryFixtures } from "./fixture.ts";
import { prepareMemoSummary } from "./input.ts";
import { DEFAULT_REPORT_DIRECTORY, MemoSummaryEvalBarError } from "./run.ts";
import { scoreMemoSummary } from "./score.ts";
import { buildMemoSummaryReport } from "./summary.ts";
import { renderMemoSummaryTable } from "./table.ts";

export class MemoSummaryRescoreError extends Schema.TaggedError<MemoSummaryRescoreError>()(
  "MemoSummaryRescoreError",
  { message: Schema.String },
) {}

const attemptFields = {
  fixture: Schema.NonEmptyTrimmedString,
  run: Schema.Int,
  path: Schema.Literal("model", "short"),
};

const GistJudgementSchema = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("judged"),
    supported: Schema.Boolean,
    unsupported: Schema.Array(Schema.String),
    reason: Schema.String,
    usage: MemoryEvalUsageSchema,
  }),
  Schema.Struct({ status: Schema.Literal("failed"), error: Schema.String }),
);

const StoredAttemptSchema = Schema.Union(
  Schema.Struct({
    ...attemptFields,
    status: Schema.Literal("completed"),
    latencyMs: Schema.Number,
    usage: MemoryEvalUsageSchema,
    output: VoiceMemoSummaryAnswerSchema,
    judge: Schema.NullOr(GistJudgementSchema),
  }),
  Schema.Struct({
    ...attemptFields,
    status: Schema.Literal("invalid", "failed"),
    error: Schema.String,
  }),
);

type StoredAttempt = typeof StoredAttemptSchema.Type;

const StoredReportSchema = Schema.Struct({
  directory: Schema.NonEmptyTrimmedString,
  model: Schema.String,
  reasoningEffort: Schema.String,
  maxOutputTokens: Schema.Number,
  promptVersion: Schema.String,
  judge: Schema.NullOr(
    Schema.Struct({ model: Schema.String, reasoning: Schema.String, promptVersion: Schema.String }),
  ),
  integrity: Schema.Struct({ runs: Schema.Int }),
  attempts: Schema.Array(StoredAttemptSchema),
});

const rescoreAttempt = (memo: MemoCase, attempt: StoredAttempt): MemoSummaryAttempt =>
  attempt.status === "completed"
    ? {
        ...attempt,
        slice: memo.value.slice,
        score: scoreMemoSummary({
          fixture: memo.value,
          prepared: memo.prepared,
          answer: attempt.output,
          path: attempt.path,
        }),
      }
    : { ...attempt, slice: memo.value.slice };

const promptWarnings = (promptVersion: string) =>
  promptVersion === MEMO_SUMMARY_PROMPT_VERSION
    ? []
    : [
        `warning: the run used prompt ${promptVersion} and the code now has ${MEMO_SUMMARY_PROMPT_VERSION}; these numbers score that prompt's stored answers against today's gold`,
      ];

export const rescoreMemoSummaryReport = Effect.fn("evals.voice.memoSummary.rescore")(function* ({
  report,
  out,
}: MemoSummaryRescoreOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const {
    integrity,
    attempts: stored,
    ...identity
  } = yield* readJsonFixture(report, StoredReportSchema);
  const fixtures = yield* readMemoSummaryFixtures(identity.directory);
  const cases = HashMap.fromIterable(
    Array.map(
      fixtures,
      ({ name, value }) => [name, { name, value, prepared: prepareMemoSummary(value) }] as const,
    ),
  );
  const attempts = yield* Effect.forEach(stored, (attempt) =>
    Option.match(HashMap.get(cases, attempt.fixture), {
      onNone: () =>
        Effect.fail(
          new MemoSummaryRescoreError({
            message: `${report} scores ${attempt.fixture}, which ${identity.directory} no longer has`,
          }),
        ),
      onSome: (memo) => Effect.succeed(rescoreAttempt(memo, attempt)),
    }),
  );
  const rescored = buildMemoSummaryReport({
    attempts,
    runs: integrity.runs,
    fixtures: Array.dedupe(Array.map(attempts, ({ fixture }) => fixture)).length,
  });
  const rescoredAtMs = yield* Clock.currentTimeMillis;
  const reportPath = Option.getOrElse(out, () =>
    path.join(DEFAULT_REPORT_DIRECTORY, `rescore-${rescoredAtMs}.json`),
  );

  yield* fileSystem.makeDirectory(path.dirname(reportPath), { recursive: true });
  yield* fileSystem.writeFileString(
    reportPath,
    JSON.stringify(
      {
        mode: "memo-summary rescore",
        createdAt: new Date(rescoredAtMs).toISOString(),
        source: report,
        ...identity,
        ...rescored,
        attempts,
      },
      null,
      2,
    ),
  );
  yield* Console.log(
    Array.join(
      [
        `voice memo-summary rescore ${report} against ${identity.directory} (no model calls)`,
        ...promptWarnings(identity.promptVersion),
        renderMemoSummaryTable(rescored, {
          model: identity.model,
          promptVersion: identity.promptVersion,
          reportPath,
        }),
      ],
      "\n",
    ),
  );

  if (!rescored.bar.passed) {
    return yield* new MemoSummaryEvalBarError({
      message: `The rescored voice memo summary report missed its bar; see ${reportPath}`,
    });
  }

  return rescored;
});
