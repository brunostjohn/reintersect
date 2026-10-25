import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type { MemoCase, MemoCaseRun, MemoSummaryRunOptions } from "./types.ts";
import { FileSystem, Path } from "@effect/platform";
import { MEMO_SUMMARY_PROMPT_VERSION } from "@reintersect/voice";
import { Array, Clock, Console, Effect, Option, pipe, Schema } from "effect";
import { evalCorpusConcurrency } from "#evals/corpus";
import { makeEvalProgress } from "#evals/progress";
import { gatePaidRun } from "#evals/structuring/frontier/estimate";
import { SUMMARY_MAX_OUTPUT_TOKENS } from "#voiceMemos/constants";
import { attemptModelMemo, attemptShortMemo, MEMO_SUMMARY_EVAL_REASONING } from "./attempt.ts";
import { readMemoSummaryFixtures } from "./fixture.ts";
import { prepareMemoSummary } from "./input.ts";
import {
  MEMO_GIST_JUDGE_MODEL,
  MEMO_GIST_JUDGE_OUTPUT_TOKENS,
  MEMO_GIST_JUDGE_PROMPT_VERSION,
  MEMO_GIST_JUDGE_REASONING,
  memoGistJudgePrompt,
} from "./judge.ts";
import { buildMemoSummaryReport } from "./summary.ts";
import { renderMemoSummaryTable } from "./table.ts";

const MEMO_SUMMARY_EXPECTED_OUTPUT_TOKENS = 700;

export const DEFAULT_REPORT_DIRECTORY = "../../.claude/experiments/voice-memo-summary";

export class MemoSummaryEvalBarError extends Schema.TaggedError<MemoSummaryEvalBarError>()(
  "MemoSummaryEvalBarError",
  { message: Schema.String },
) {}

const plannedCalls = (options: MemoSummaryRunOptions, cases: ReadonlyArray<MemoCase>) =>
  pipe(
    cases,
    Array.filter(({ prepared }) => !prepared.short),
    Array.flatMap(({ prepared }) =>
      Array.flatMap(
        Array.range(1, options.runs),
        (): ReadonlyArray<PlannedCall> => [
          {
            label: "voice memo summary",
            model: options.model,
            reasoning: MEMO_SUMMARY_EVAL_REASONING,
            prompt: `${prepared.request.system}\n\n${prepared.request.prompt}`,
            outputTokens: MEMO_SUMMARY_EXPECTED_OUTPUT_TOKENS,
          },
          ...(options.judge
            ? [
                {
                  label: "gist judge",
                  model: MEMO_GIST_JUDGE_MODEL,
                  reasoning: MEMO_GIST_JUDGE_REASONING,
                  prompt: memoGistJudgePrompt({ prepared, headline: "", gist: "" }),
                  outputTokens: MEMO_GIST_JUDGE_OUTPUT_TOKENS,
                },
              ]
            : []),
        ],
      ),
    ),
  );

const planMemoSummaryRun = Effect.fn("evals.voice.memoSummary.plan")(function* (
  options: MemoSummaryRunOptions,
) {
  const fixtures = yield* readMemoSummaryFixtures(options.directory);
  const cases = Array.map(
    fixtures,
    ({ name, value }): MemoCase => ({ name, value, prepared: prepareMemoSummary(value) }),
  );

  return { cases, calls: plannedCalls(options, cases) };
});

export const estimateMemoSummaryRun = (options: MemoSummaryRunOptions) =>
  Effect.flatMap(planMemoSummaryRun(options), ({ calls }) =>
    gatePaidRun({ calls, allowPaid: false }),
  );

export const runMemoSummaryEval = Effect.fn("evals.voice.memoSummary.run")(function* (
  options: MemoSummaryRunOptions,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const { cases, calls } = yield* planMemoSummaryRun(options);

  yield* gatePaidRun({ calls, allowPaid: options.allowPaid });

  const concurrency = yield* evalCorpusConcurrency;
  const startedAtMs = yield* Clock.currentTimeMillis;
  const plan = Array.flatMap(cases, (memo) =>
    Array.map(
      Array.range(1, options.runs),
      (run): MemoCaseRun => ({ ...memo, run, model: options.model, judge: options.judge }),
    ),
  );
  const progress = yield* makeEvalProgress("voice memo-summary", plan.length);

  const attempts = yield* Effect.forEach(
    plan,
    (entry) =>
      Effect.if(entry.prepared.short, {
        onTrue: () => Effect.succeed(attemptShortMemo(entry)),
        onFalse: () => attemptModelMemo(entry),
      }).pipe(
        Effect.tap(({ fixture, status }) => progress.step(`${fixture} run ${entry.run} ${status}`)),
      ),
    { concurrency },
  );
  const report = buildMemoSummaryReport({ attempts, runs: options.runs, fixtures: cases.length });
  const reportPath = Option.getOrElse(options.out, () =>
    path.join(DEFAULT_REPORT_DIRECTORY, `run-${startedAtMs}.json`),
  );

  yield* fileSystem.makeDirectory(path.dirname(reportPath), { recursive: true });
  yield* fileSystem.writeFileString(
    reportPath,
    JSON.stringify(
      {
        mode: "memo-summary run",
        createdAt: new Date(startedAtMs).toISOString(),
        directory: options.directory,
        model: options.model,
        reasoningEffort: MEMO_SUMMARY_EVAL_REASONING,
        maxOutputTokens: SUMMARY_MAX_OUTPUT_TOKENS,
        promptVersion: MEMO_SUMMARY_PROMPT_VERSION,
        judge: options.judge
          ? {
              model: MEMO_GIST_JUDGE_MODEL,
              reasoning: MEMO_GIST_JUDGE_REASONING,
              promptVersion: MEMO_GIST_JUDGE_PROMPT_VERSION,
            }
          : null,
        ...report,
        attempts,
      },
      null,
      2,
    ),
  );
  yield* Console.log(
    renderMemoSummaryTable(report, {
      model: options.model,
      promptVersion: MEMO_SUMMARY_PROMPT_VERSION,
      reportPath,
    }),
  );

  if (!report.bar.passed) {
    return yield* new MemoSummaryEvalBarError({
      message: `The voice memo summary eval missed its bar; see ${reportPath}`,
    });
  }
});
