import type { SettledOutput } from "@reintersect/chat-structuring/contract";
import type { AnsweredCall, ReplayOptions } from "#evals/structuring/replay/types";
import { Array, Console, Effect, HashMap, Match, Option } from "effect";
import {
  STRUCTURING_SETTLED_PROMPT_VERSION,
  STRUCTURING_STATUS_PROMPT_VERSION,
} from "#circleChat/prompts/cards";
import { gatePaidRun } from "#evals/structuring/frontier/estimate";
import { replayRoute } from "#evals/structuring/replay/context";
import { joinLabels, readJsonl } from "#evals/structuring/replay/load";
import {
  callCounts,
  renderSettledAsks,
  renderSettledReplay,
  renderStatusReplay,
  settledRunCounts,
} from "#evals/structuring/replay/render";
import {
  integrityOf,
  renderIntegrity,
  requireLabelled,
  writeReplayArtifacts,
} from "#evals/structuring/replay/report";
import {
  ReusedSettledRowSchema,
  SettledLabelSchema,
  SettledLoggedRowSchema,
  StatusLabelSchema,
  StatusLoggedRowSchema,
} from "#evals/structuring/replay/schema";
import { scoreSettledReplay, scoreStatusReplay } from "#evals/structuring/replay/score";
import { planSettled, replaySettled, settledCalls } from "#evals/structuring/replay/settled";
import { planStatus, replayStatus, statusCalls } from "#evals/structuring/replay/status";
import { PRODUCTION_GATE } from "#evals/structuring/replay/types";

const reusedAnswers = (options: ReplayOptions) =>
  Option.match(options.answers, {
    onNone: () => Effect.succeed(HashMap.empty<string, AnsweredCall<SettledOutput>>()),
    onSome: (path) =>
      Effect.map(readJsonl({ path, schema: ReusedSettledRowSchema }), ({ rows }) =>
        HashMap.fromIterable(
          Array.filterMap(rows, ({ id, answer }) =>
            answer._tag === "Answered" ? Option.some([id, answer] as const) : Option.none(),
          ),
        ),
      ),
  });

const prepareSettled = Effect.fn("evals.structuring.replay.settled.prepare")(function* (
  options: ReplayOptions,
) {
  const inputs = yield* readJsonl({ path: options.inputs, schema: SettledLoggedRowSchema });
  const labels = yield* readJsonl({ path: options.labels, schema: SettledLabelSchema });
  const route = yield* replayRoute("settled");

  const joined = joinLabels({ inputs, labels });
  const integrity = integrityOf({
    inputs,
    labels,
    joined,
    promptVersion: STRUCTURING_SETTLED_PROMPT_VERSION,
    rowPromptVersion: ({ promptVersion }) => promptVersion,
  });
  const plans = Array.map(joined.pairs, ({ row, label }) => planSettled(row, label));
  const reused = yield* reusedAnswers(options);
  const fresh = Array.filter(plans, ({ row }) => !HashMap.has(reused, row.id));

  yield* Console.log(
    Array.join(
      [
        ...renderIntegrity(integrity),
        renderSettledAsks(plans),
        `  answers reused from an earlier run: ${plans.length - fresh.length} of ${plans.length} rows`,
      ],
      "\n",
    ),
  );
  yield* requireLabelled(integrity);

  return {
    integrity,
    route,
    plans,
    reused,
    calls: settledCalls({ plans: fresh, route }),
  };
});

const prepareStatus = Effect.fn("evals.structuring.replay.status.prepare")(function* (
  options: ReplayOptions,
) {
  const inputs = yield* readJsonl({ path: options.inputs, schema: StatusLoggedRowSchema });
  const labels = yield* readJsonl({ path: options.labels, schema: StatusLabelSchema });
  const route = yield* replayRoute("status");

  const joined = joinLabels({ inputs, labels });
  const integrity = integrityOf({
    inputs,
    labels,
    joined,
    promptVersion: STRUCTURING_STATUS_PROMPT_VERSION,
    rowPromptVersion: ({ promptVersion }) => promptVersion,
  });
  const plans = Array.map(joined.pairs, ({ row, label }) =>
    planStatus(row, { phase: label.phase, waitingOn: label.waitingOn }),
  );

  yield* Console.log(Array.join(renderIntegrity(integrity), "\n"));
  yield* requireLabelled(integrity);

  return { integrity, route, plans, calls: statusCalls({ plans, route }) };
});

const runSettledReplay = Effect.fn("evals.structuring.replay.settled.run")(function* (
  options: ReplayOptions,
) {
  const { integrity, route, plans, reused, calls } = yield* prepareSettled(options);

  yield* gatePaidRun({ calls, allowPaid: options.allowPaid });

  const results = yield* Effect.forEach(
    plans,
    (plan) => replaySettled({ plan, route, reused: HashMap.get(reused, plan.row.id) }),
    { concurrency: options.concurrency },
  );
  const score = scoreSettledReplay(results);

  yield* Console.log(renderSettledReplay(results, score));
  yield* writeReplayArtifacts({
    options,
    rows: results,
    artifact: {
      mode: "structuring-replay",
      task: "settled",
      route: route.primary,
      productionGate: PRODUCTION_GATE,
      integrity,
      counts: settledRunCounts(results),
      answers: Option.getOrNull(options.answers),
      reused: HashMap.size(reused),
      score,
    },
  });
});

const runStatusReplay = Effect.fn("evals.structuring.replay.status.run")(function* (
  options: ReplayOptions,
) {
  const { integrity, route, plans, calls } = yield* prepareStatus(options);

  yield* gatePaidRun({ calls, allowPaid: options.allowPaid });

  const results = yield* Effect.forEach(plans, (plan) => replayStatus({ plan, route }), {
    concurrency: options.concurrency,
  });
  const score = scoreStatusReplay(results);

  yield* Console.log(renderStatusReplay(results, score));
  yield* writeReplayArtifacts({
    options,
    rows: results,
    artifact: {
      mode: "structuring-replay",
      task: "status",
      route: route.primary,
      integrity,
      counts: callCounts(Array.map(results, ({ answer }) => answer)),
      score,
    },
  });
});

export const estimateReplay = (options: ReplayOptions) =>
  Match.value(options.task).pipe(
    Match.when("settled", () => Effect.map(prepareSettled(options), ({ calls }) => calls)),
    Match.when("status", () => Effect.map(prepareStatus(options), ({ calls }) => calls)),
    Match.exhaustive,
    Effect.flatMap((calls) => gatePaidRun({ calls, allowPaid: false })),
  );

export const runReplay = (options: ReplayOptions) =>
  Match.value(options.task).pipe(
    Match.when("settled", () => runSettledReplay(options)),
    Match.when("status", () => runStatusReplay(options)),
    Match.exhaustive,
    Effect.asVoid,
  );
