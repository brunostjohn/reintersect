import type { ProviderRoute } from "#circleChat/route/types";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type { PromiseCallRecord, PromiseSettled } from "#evals/structuring/promise/artifact";
import type { LoggedPromiseRow } from "#evals/structuring/promise/replaySchema";
import type { LabelledPromise, RowSettlement } from "#evals/structuring/promise/replayScore";
import type { PromiseReplayOptions } from "#evals/structuring/promise/types";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { Array, Cause, Console, Effect, Exit, HashSet, Option, Ref, Schema } from "effect";
import { PROMISE_MIN_CONFIDENCE, PROMISE_PROMPT_VERSION } from "#dmExtras/constants";
import { extractPromises } from "#dmExtras/promises/extract";
import { promisePrompt } from "#dmExtras/promises/prompt";
import { settlePromises } from "#dmExtras/promises/settle";
import {
  EXPERIMENTS_DIRECTORY,
  timestampedName,
  writeJsonlFiles,
  writeRunArtifact,
} from "#evals/structuring/artifacts";
import { EVAL_ORGANIZATION_ID } from "#evals/structuring/assign/modelCalls";
import { gatePaidRun } from "#evals/structuring/frontier/estimate";
import { EMPTY_SETTLED } from "#evals/structuring/promise/artifact";
import {
  PROMISE_OUTPUT_OVERHEAD_TOKENS,
  PROMISE_OUTPUT_TOKENS_PER_TARGET,
} from "#evals/structuring/promise/input";
import {
  acceptedAnswer,
  promiseAnswersOf,
  sameSettled,
  settledOf,
} from "#evals/structuring/promise/outcome";
import {
  renderReplayIntegrity,
  renderReplaySummary,
  replayIntegrityOf,
  usageOf,
} from "#evals/structuring/promise/replayReport";
import {
  LoggedPromiseRowSchema,
  PromiseVerdictLabelSchema,
  StoredPromiseRowSchema,
} from "#evals/structuring/promise/replaySchema";
import {
  fateOf,
  fateTable,
  labelledPromisesOf,
  unlabelledOf,
} from "#evals/structuring/promise/replayScore";
import { withRecordedCalls } from "#evals/structuring/promise/run";
import { joinLabels, readJsonl } from "#evals/structuring/replay/load";
import { loadEvalRoute } from "#evals/structuring/routes";

const FAILURE_TEXT_MAX = 600;

const PROMISE_REPLAY_CONCURRENCY = 8;

const PROMISE_REPLAY_DIRECTORY = `${EXPERIMENTS_DIRECTORY}/promise-replay`;

class PromiseReplayIntegrityError extends Schema.TaggedError<PromiseReplayIntegrityError>()(
  "PromiseReplayIntegrityError",
  { message: Schema.String },
) {}

interface ReplayedRow {
  readonly rowId: string;
  readonly source: LoggedPromiseRow["source"];
  readonly outcome: "ran" | "failed";
  readonly failure: string | null;
  readonly calls: ReadonlyArray<PromiseCallRecord>;
  readonly settled: PromiseSettled;
  readonly logged: PromiseSettled;
  readonly parity: boolean;
}

const loggedSettled = (row: LoggedPromiseRow) =>
  Option.match(acceptedAnswer(row.input, [row.output]), {
    onNone: () => EMPTY_SETTLED,
    onSome: (answer) =>
      settledOf(
        settlePromises({ input: row.input, answer, minConfidence: PROMISE_MIN_CONFIDENCE }),
      ),
  });

const plannedCalls = (rows: ReadonlyArray<LoggedPromiseRow>, route: ProviderRoute) =>
  Array.map(
    rows,
    (row): PlannedCall => ({
      label: "promise replay",
      model: route.model,
      reasoning: route.reasoning,
      prompt: promisePrompt(row.input),
      outputTokens:
        PROMISE_OUTPUT_OVERHEAD_TOKENS +
        PROMISE_OUTPUT_TOKENS_PER_TARGET * row.input.targets.length,
    }),
  );

const preparePromiseReplay = Effect.fn("evals.structuring.promise.replay.prepare")(function* (
  options: PromiseReplayOptions,
) {
  const inputs = yield* readJsonl({ path: options.inputs, schema: LoggedPromiseRowSchema });
  const labels = yield* readJsonl({ path: options.labels, schema: PromiseVerdictLabelSchema });
  const promises = yield* readJsonl({ path: options.promises, schema: StoredPromiseRowSchema });
  const route = yield* loadEvalRoute("promise");

  const rows = Array.dedupeWith(inputs.rows, (left, right) => left.id === right.id);
  const joined = joinLabels({ inputs: promises, labels });
  const labelled = labelledPromisesOf({ pairs: joined.pairs, rows });
  const integrity = replayIntegrityOf({
    inputs,
    labels,
    promises,
    joined,
    labelled,
    rows,
    promptVersion: PROMISE_PROMPT_VERSION,
  });

  yield* Console.log(Array.join(renderReplayIntegrity(integrity), "\n"));

  if (integrity.readable === 0) {
    return yield* new PromiseReplayIntegrityError({
      message:
        "No labelled promise stands on a line a logged call read, so there is nothing to score.",
    });
  }

  return { rows, labelled, integrity, route, calls: plannedCalls(rows, route) };
});

const replayRow = (row: LoggedPromiseRow) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<PromiseCallRecord>>([]);

    const exit = yield* extractPromises({
      input: row.input,
      organizationId: EVAL_ORGANIZATION_ID,
      requestKey: `promise-replay-${row.id}`,
      privacy: true,
    }).pipe(withRecordedCalls(calls), Effect.exit);
    const recorded = yield* Ref.get(calls);
    const logged = loggedSettled(row);
    const settled = Exit.match(exit, {
      onFailure: () => EMPTY_SETTLED,
      onSuccess: settledOf,
    });

    return {
      rowId: row.id,
      source: row.source,
      outcome: Exit.isSuccess(exit) ? "ran" : "failed",
      failure: Exit.match(exit, {
        onFailure: (cause) => Cause.pretty(cause).slice(0, FAILURE_TEXT_MAX),
        onSuccess: () => null,
      }),
      calls: recorded,
      settled,
      logged,
      parity: sameSettled(settled, logged),
    } satisfies ReplayedRow;
  });

const settlementsOf = (
  rows: ReadonlyArray<LoggedPromiseRow>,
  replayed: ReadonlyArray<ReplayedRow>,
  pick: (row: ReplayedRow) => PromiseSettled,
) =>
  Array.zipWith(rows, replayed, (row, result): RowSettlement => ({ row, settled: pick(result) }));

const judged = (
  labelled: ReadonlyArray<LabelledPromise>,
  settlements: ReadonlyArray<RowSettlement>,
) => {
  const fate = fateOf(settlements);

  return Array.map(labelled, (promise) => ({ labelled: promise, fate: fate(promise) }));
};

export const estimatePromiseReplay = (options: PromiseReplayOptions) =>
  Effect.flatMap(preparePromiseReplay(options), ({ calls }) =>
    gatePaidRun({ calls, allowPaid: false }),
  );

export const runPromiseReplay = Effect.fn("evals.structuring.promise.replay.run")(function* (
  options: PromiseReplayOptions,
) {
  const { rows, labelled, integrity, route, calls } = yield* preparePromiseReplay(options);

  yield* gatePaidRun({ calls, allowPaid: options.allowPaid });

  const replayed = yield* Effect.forEach(rows, replayRow, {
    concurrency: PROMISE_REPLAY_CONCURRENCY,
  });
  const logged = settlementsOf(rows, replayed, ({ logged: settled }) => settled);
  const current = settlementsOf(rows, replayed, ({ settled }) => settled);
  const loggedJudged = judged(labelled, logged);
  const currentJudged = judged(labelled, current);
  const loggedUnlabelled = unlabelledOf(labelled, logged);
  const currentUnlabelled = unlabelledOf(labelled, current);
  const loggedLines = HashSet.fromIterable(
    Array.map(loggedUnlabelled, ({ rowId, messageId }) => `${rowId}/${messageId}`),
  );
  const unlabelled = Array.map(currentUnlabelled, (extraction) => ({
    ...extraction,
    alsoLogged: HashSet.has(loggedLines, `${extraction.rowId}/${extraction.messageId}`),
  }));
  const summary = {
    usage: usageOf(Array.flatMap(replayed, ({ calls: recorded }) => recorded)),
    failed: Array.filter(replayed, ({ outcome }) => outcome === "failed").length,
    unanswered: Array.filter(
      Array.zip(rows, replayed),
      ([row, { outcome, calls: recorded }]) =>
        outcome === "ran" && Option.isNone(acceptedAnswer(row.input, promiseAnswersOf(recorded))),
    ).length,
    parity: Array.filter(replayed, ({ parity }) => parity).length,
    logged: fateTable(loggedJudged),
    replayed: fateTable(currentJudged),
    unlabelled: {
      logged: loggedUnlabelled.length,
      replayed: unlabelled.length,
      newToReplay: Array.filter(unlabelled, ({ alsoLogged }) => !alsoLogged).length,
    },
  };
  const directory = yield* Option.match(options.out, {
    onNone: () =>
      Effect.map(timestampedName("replay"), (name) => `${PROMISE_REPLAY_DIRECTORY}/${name}`),
    onSome: (chosen) => Effect.succeed(chosen),
  });

  yield* Console.log(
    Array.join(
      [
        `structuring promise replay: prompt ${PROMISE_PROMPT_VERSION}, contract ${STRUCTURING_CONTRACT_VERSION}, ${route.model} at ${route.reasoning} reasoning, production cut-off ${PROMISE_MIN_CONFIDENCE}, AI observability privacy mode on for every call`,
        ...renderReplaySummary(summary, replayed.length),
      ],
      "\n",
    ),
  );

  const artifact = yield* writeRunArtifact({
    directory,
    artifact: {
      mode: "structuring-promise-replay",
      identity: {
        promptVersion: PROMISE_PROMPT_VERSION,
        contract: STRUCTURING_CONTRACT_VERSION,
        minConfidence: PROMISE_MIN_CONFIDENCE,
        route,
        privacy: true,
      },
      integrity,
      summary,
    },
  });

  yield* writeJsonlFiles({
    directory,
    files: [
      {
        name: "labelled.jsonl",
        rows: Array.zipWith(loggedJudged, currentJudged, (before, after) => ({
          id: after.labelled.promise.id,
          verdict: after.labelled.label.verdict,
          class: after.labelled.label.class,
          note: after.labelled.label.note,
          source: after.labelled.promise.source,
          line: after.labelled.line,
          earlierLines: after.labelled.earlierLines,
          readable: after.labelled.readable,
          storedText: after.labelled.promise.text,
          logged: before.fate,
          replayed: after.fate,
        })),
      },
      { name: "unlabelled.jsonl", rows: unlabelled },
      { name: "rows.jsonl", rows: replayed },
    ],
  });
  yield* Console.log(
    `artifacts: ${artifact} with labelled.jsonl, unlabelled.jsonl and rows.jsonl beside it`,
  );

  return summary;
});
