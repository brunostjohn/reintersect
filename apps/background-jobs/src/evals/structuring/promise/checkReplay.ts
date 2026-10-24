import type { ProviderRoute } from "#circleChat/route/types";
import type { PromiseCheckAnswer } from "#dmExtras/promises/checkPrompt";
import type { PromiseCheckVerdict } from "#dmExtras/promises/checkVerdict";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type { LoggedCheckRow } from "#evals/structuring/promise/checkReplaySchema";
import type { CheckReading, JudgedCheck } from "#evals/structuring/promise/checkReplayScore";
import type { PromiseCheckReplayOptions } from "#evals/structuring/promise/types";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { Array, Cause, Console, Effect, Exit, Option } from "effect";
import { PROMISE_CHECK_CUTOFFS, PROMISE_CHECK_PROMPT_VERSION } from "#dmExtras/constants";
import { promiseCheckTask } from "#dmExtras/promises/check";
import { promiseCheckPrompt } from "#dmExtras/promises/checkPrompt";
import {
  promiseCheckEffect,
  promiseCheckProblems,
  settlePromiseCheck,
} from "#dmExtras/promises/checkVerdict";
import { runDmTask } from "#dmExtras/task";
import {
  EXPERIMENTS_DIRECTORY,
  timestampedName,
  writeJsonlFiles,
  writeRunArtifact,
} from "#evals/structuring/artifacts";
import { EVAL_ORGANIZATION_ID } from "#evals/structuring/assign/modelCalls";
import { gatePaidRun } from "#evals/structuring/frontier/estimate";
import { renderCheckScore } from "#evals/structuring/promise/checkReplayReport";
import {
  CheckLabelSchema,
  LoggedCheckRowSchema,
} from "#evals/structuring/promise/checkReplaySchema";
import { readingOf, scoreCheckSlices } from "#evals/structuring/promise/checkReplayScore";
import { usageOf } from "#evals/structuring/promise/replayReport";
import { joinLabels, readJsonl } from "#evals/structuring/replay/load";
import { integrityOf, renderIntegrity, requireLabelled } from "#evals/structuring/replay/report";
import { loadEvalRoute } from "#evals/structuring/routes";

const CHECK_REPLAY_CONCURRENCY = 8;

const CHECK_OUTPUT_TOKENS = 120;

const FAILURE_TEXT_MAX = 600;

const STANDS: PromiseCheckVerdict = { _tag: "Stands", ignored: Option.none() };

const readingFor = (row: LoggedCheckRow, answer: Option.Option<PromiseCheckAnswer>) => {
  const verdict = Option.match(answer, {
    onNone: () => STANDS,
    onSome: (valid) =>
      settlePromiseCheck({ input: row.input, answer: valid, cutoffs: PROMISE_CHECK_CUTOFFS }),
  });

  return readingOf(verdict, promiseCheckEffect(row.input, verdict));
};

const loggedReading = (row: LoggedCheckRow) =>
  readingFor(
    row,
    Option.filter(
      Option.fromNullable(row.output),
      (output) => promiseCheckProblems(row.input)(output).length === 0,
    ),
  );

const plannedCalls = (rows: ReadonlyArray<LoggedCheckRow>, route: ProviderRoute) =>
  Array.map(
    rows,
    (row): PlannedCall => ({
      label: "promise check replay",
      model: route.model,
      reasoning: route.reasoning,
      prompt: promiseCheckPrompt(row.input),
      outputTokens: CHECK_OUTPUT_TOKENS,
    }),
  );

const prepareCheckReplay = Effect.fn("evals.structuring.promise.checkReplay.prepare")(function* (
  options: PromiseCheckReplayOptions,
) {
  const inputs = yield* readJsonl({ path: options.inputs, schema: LoggedCheckRowSchema });
  const labels = yield* readJsonl({ path: options.labels, schema: CheckLabelSchema });
  const route = yield* loadEvalRoute("promise_check");

  const joined = joinLabels({ inputs, labels });
  const integrity = integrityOf({
    inputs,
    labels,
    joined,
    promptVersion: PROMISE_CHECK_PROMPT_VERSION,
    rowPromptVersion: ({ promptVersion }) => promptVersion,
  });
  const priced = Array.isNonEmptyReadonlyArray(joined.pairs)
    ? Array.map(joined.pairs, ({ row }) => row)
    : Array.dedupeWith(inputs.rows, (left, right) => left.id === right.id);

  yield* Console.log(
    Array.join(
      [
        ...renderIntegrity(integrity),
        ...(Array.isNonEmptyReadonlyArray(joined.pairs)
          ? []
          : ["  no labelled row yet: the estimate prices every decoded row"]),
      ],
      "\n",
    ),
  );

  return { integrity, route, pairs: joined.pairs, calls: plannedCalls(priced, route) };
});

const replayCheck = ({
  row,
  label,
}: {
  readonly row: LoggedCheckRow;
  readonly label: JudgedCheck["label"];
}) =>
  Effect.gen(function* () {
    const exit = yield* runDmTask({
      ...promiseCheckTask(row.input, EVAL_ORGANIZATION_ID),
      requestKey: `promise-check-replay-${row.id}`,
    }).pipe(Effect.exit);
    const result = Exit.match(exit, {
      onFailure: () => Option.none(),
      onSuccess: (answered) => Option.some(answered),
    });
    const answer = Option.flatMap(result, ({ answer: valid }) => valid);
    const reading: CheckReading = readingFor(row, answer);
    const logged = loggedReading(row);

    return {
      rowId: row.id,
      source: row.source,
      label,
      outcome: Exit.isSuccess(exit) ? ("ran" as const) : ("failed" as const),
      failure: Exit.match(exit, {
        onFailure: (cause) => Cause.pretty(cause).slice(0, FAILURE_TEXT_MAX),
        onSuccess: () => null,
      }),
      calls: Option.match(result, {
        onNone: () => [],
        onSome: ({ repaired, costUsd, latencyMs, route }) => [
          {
            call: repaired ? ("repair" as const) : ("initial" as const),
            provider: route.provider,
            model: route.model,
            reasoning: route.reasoning,
            costUsd: Option.getOrNull(costUsd),
            latencyMs,
            promptChars: promiseCheckPrompt(row.input).length,
            answer: null,
          },
        ],
      }),
      answer: Option.getOrNull(Option.flatMap(result, ({ last }) => last)),
      usable: Option.isSome(answer),
      reading,
      logged,
      parity: reading.verdict === logged.verdict && reading.effect === logged.effect,
    };
  });

export const estimateCheckReplay = (options: PromiseCheckReplayOptions) =>
  Effect.flatMap(prepareCheckReplay(options), ({ calls }) =>
    gatePaidRun({ calls, allowPaid: false }),
  );

export const runCheckReplay = Effect.fn("evals.structuring.promise.checkReplay.run")(function* (
  options: PromiseCheckReplayOptions,
) {
  const { integrity, route, pairs, calls } = yield* prepareCheckReplay(options);

  yield* requireLabelled(integrity);
  yield* gatePaidRun({ calls, allowPaid: options.allowPaid });

  const replayed = yield* Effect.forEach(pairs, replayCheck, {
    concurrency: CHECK_REPLAY_CONCURRENCY,
  });
  const usage = usageOf(Array.flatMap(replayed, ({ calls: recorded }) => recorded));
  const ran = Array.filter(replayed, ({ outcome }) => outcome === "ran");
  const summary = {
    usage,
    failed: replayed.length - ran.length,
    unusable: Array.filter(ran, ({ usable }) => !usable).length,
    parity: Array.filter(ran, ({ parity }) => parity).length,
    replayed: scoreCheckSlices(Array.map(ran, ({ label, reading }) => ({ label, reading }))),
    logged: scoreCheckSlices(
      Array.map(replayed, ({ label, logged }) => ({ label, reading: logged })),
    ),
  };
  const directory = yield* Option.match(options.out, {
    onNone: () =>
      Effect.map(
        timestampedName("check"),
        (name) => `${EXPERIMENTS_DIRECTORY}/promise-replay/${name}`,
      ),
    onSome: (chosen) => Effect.succeed(chosen),
  });

  yield* Console.log(
    Array.join(
      [
        `structuring promise check-replay: check prompt ${PROMISE_CHECK_PROMPT_VERSION}, contract ${STRUCTURING_CONTRACT_VERSION}, ${route.model} at ${route.reasoning} reasoning, cut-offs moved ${PROMISE_CHECK_CUTOFFS.moved}, closed ${PROMISE_CHECK_CUTOFFS.closed}, done ${PROMISE_CHECK_CUTOFFS.done}, not_a_promise ${PROMISE_CHECK_CUTOFFS.notPromise}, AI observability privacy mode on for every call`,
        `usage: ${replayed.length} reads, ${usage.calls} answered (${usage.repairs} needed the repair pass), $${usage.costUsd.toFixed(4)}, latency p50 ${Math.round(usage.latency.p50Ms ?? 0)} ms and p95 ${Math.round(usage.latency.p95Ms ?? 0)} ms; ${summary.unusable} left with no usable answer (read as stands, as production does)`,
        ...(summary.failed > 0
          ? [
              `INCOMPLETE: ${summary.failed} of ${replayed.length} reads failed and are left out of the replayed scores, so the replayed numbers are not comparable with the logged ones`,
            ]
          : []),
        `parity: ${summary.parity} of ${ran.length} reads that ran settle to the same verdict and effect as the logged answer does today`,
        ...renderCheckScore("replayed, every labelled row", summary.replayed.all),
        ...renderCheckScore("replayed, rows not marked hard", summary.replayed.notHard),
        ...renderCheckScore("as logged, every labelled row", summary.logged.all),
        ...renderCheckScore("as logged, rows not marked hard", summary.logged.notHard),
      ],
      "\n",
    ),
  );

  const artifact = yield* writeRunArtifact({
    directory,
    artifact: {
      mode: "structuring-promise-check-replay",
      identity: {
        checkPromptVersion: PROMISE_CHECK_PROMPT_VERSION,
        contract: STRUCTURING_CONTRACT_VERSION,
        cutoffs: PROMISE_CHECK_CUTOFFS,
        route,
        privacy: true,
      },
      integrity,
      summary,
    },
  });

  yield* writeJsonlFiles({ directory, files: [{ name: "rows.jsonl", rows: replayed }] });
  yield* Console.log(`artifacts: ${artifact} with rows.jsonl beside it`);

  return summary;
});
