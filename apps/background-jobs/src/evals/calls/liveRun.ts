import type { NamedCallLiveFixture } from "./liveFixture";
import type { LiveAttempt } from "./types";
import { FileSystem, Path } from "@effect/platform";
import {
  buildCallMinutePrompt,
  CALL_MINUTE_PROMPT_VERSION,
  CallMinuteOutput,
} from "@reintersect/agent-memory/prompts";
import { Array, Clock, Console, Duration, Effect, Option, Schema } from "effect";
import { generateObject } from "#ai";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import { evalCorpusConcurrency } from "#evals/corpus";
import { makeEvalProgress } from "#evals/progress";
import { readCallLiveFixtures } from "./liveFixture";
import { scoreLiveWindow } from "./liveScore";
import { buildLiveReport } from "./liveSummary";
import { renderLiveTable } from "./liveTable";

export const CALL_LIVE_EVAL_DEFAULT_MODEL = "openai/gpt-5.6-luna";

const CALL_LIVE_EVAL_REASONING_EFFORT = "minimal";

const DEFAULT_REPORT_DIRECTORY = "../../.claude/experiments/calls-live";

export class CallLiveEvalBarError extends Schema.TaggedError<CallLiveEvalBarError>()(
  "CallLiveEvalBarError",
  { message: Schema.String },
) {}

interface RunCallLiveEvalOptions {
  readonly directory: string;
  readonly runs: number;
  readonly model: string;
  readonly out: Option.Option<string>;
}

interface LiveWindowRun extends NamedCallLiveFixture {
  readonly model: string;
  readonly run: number;
}

const withLiveRetry = withModelRetry({
  timeout: Duration.seconds(30),
  schedule: makeModelRetrySchedule({
    base: Duration.seconds(1),
    delayCap: Duration.seconds(8),
    totalBudget: Duration.minutes(1),
  }),
});

const attemptWindow = ({ name, value, model, run }: LiveWindowRun) =>
  generateObject({
    model,
    prompt: buildCallMinutePrompt(value),
    schema: CallMinuteOutput,
    reasoningEffort: CALL_LIVE_EVAL_REASONING_EFFORT,
    observability: {
      spanName: "evals.calls.live.minute",
      prompt: { name: "call-minute", version: CALL_MINUTE_PROMPT_VERSION },
      properties: { feature: "call_live_minute", fixture: name },
    },
  }).pipe(
    Effect.timed,
    withLiveRetry,
    Effect.map(
      ([duration, response]): LiveAttempt => ({
        fixture: name,
        run,
        completed: true,
        latencyMs: Duration.toMillis(duration),
        usage: {
          inputTokens: response.usage.inputTokens ?? 0,
          outputTokens: response.usage.outputTokens ?? 0,
          costUsd: response.costUsd ?? 0,
        },
        output: response.value,
        score: scoreLiveWindow({ fixture: value, output: response.value }),
      }),
    ),
    Effect.catchAll((error) =>
      Effect.succeed<LiveAttempt>({ fixture: name, run, completed: false, error: String(error) }),
    ),
  );

export const runCallLiveEval = Effect.fn("evals.calls.live")(function* ({
  directory,
  runs,
  model,
  out,
}: RunCallLiveEvalOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const fixtures = yield* readCallLiveFixtures(directory);
  const concurrency = yield* evalCorpusConcurrency;
  const startedAtMs = yield* Clock.currentTimeMillis;
  const plan = Array.flatMap(fixtures, (fixture) =>
    Array.map(Array.range(1, runs), (run) => ({ ...fixture, model, run })),
  );
  const progress = yield* makeEvalProgress("calls live", plan.length);

  const attempts = yield* Effect.forEach(
    plan,
    (window) =>
      attemptWindow(window).pipe(
        Effect.tap(({ fixture, completed }) =>
          progress.step(`${fixture} run ${window.run}${completed ? "" : " failed"}`),
        ),
      ),
    { concurrency },
  );
  const report = buildLiveReport({ attempts, runs, windows: fixtures.length });
  const reportPath = Option.getOrElse(out, () =>
    path.join(DEFAULT_REPORT_DIRECTORY, `run-${startedAtMs}.json`),
  );

  yield* fileSystem.makeDirectory(path.dirname(reportPath), { recursive: true });
  yield* fileSystem.writeFileString(
    reportPath,
    JSON.stringify(
      {
        mode: "live",
        createdAt: new Date(startedAtMs).toISOString(),
        directory,
        model,
        reasoningEffort: CALL_LIVE_EVAL_REASONING_EFFORT,
        promptVersion: CALL_MINUTE_PROMPT_VERSION,
        ...report,
        attempts,
      },
      null,
      2,
    ),
  );
  yield* Console.log(
    renderLiveTable(report, { model, promptVersion: CALL_MINUTE_PROMPT_VERSION, reportPath }),
  );

  if (!report.bar.passed) {
    return yield* new CallLiveEvalBarError({
      message: `The live call eval missed its bar; see ${reportPath}`,
    });
  }
});
