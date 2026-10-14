import type { StateModelOutputs } from "#circleChat/cards/stateWrite";
import type { LoggedCardRun } from "#circleChat/cards/tasks";
import type { CardStateResult, RunCardRefreshOptions } from "#circleChat/cards/types";
import { deferredSignalAskAtMs, settledAsk } from "@reintersect/chat-structuring/status";
import { Array, Clock, Effect, Either, Option } from "effect";
import { statusActsOf, writeMessageActLog } from "#circleChat/actLog";
import { checkAgreementWithJev, gateOnSecondKey } from "#circleChat/agreed/secondKey";
import { needsStatusModel } from "#circleChat/cards/gates";
import { settledVerdict } from "#circleChat/cards/inference";
import { loadCardContext } from "#circleChat/cards/load";
import { withCardLock } from "#circleChat/cards/lock";
import { writeCardTaskLogRows } from "#circleChat/cards/log";
import { cardTaskRows } from "#circleChat/cards/logRows";
import { resolveCardStatus } from "#circleChat/cards/resolve";
import { NO_MODEL_OUTPUTS, writeCardState } from "#circleChat/cards/stateWrite";
import {
  runSettledTask,
  runStatusTask,
  settledAskOptions,
  validOutput,
} from "#circleChat/cards/tasks";
import { structuringSettings } from "#circleChat/config";
import { openCircle } from "#circleChat/place/circle";
import { structuringUltrafast } from "#circleChat/route/ultrafast";

const skipped = (reason: Extract<CardStateResult, { _tag: "Skipped" }>["reason"]) =>
  ({ _tag: "Skipped", reason }) satisfies CardStateResult;

const refreshState = Effect.fn("circleChat.cards.state.refresh")(function* ({
  teamId,
  postId,
  requestKey,
}: RunCardRefreshOptions) {
  const settings = yield* structuringSettings;
  const nowMs = yield* Clock.currentTimeMillis;

  const opened = yield* openCircle(teamId);

  if (Either.isLeft(opened)) return skipped(opened.left);

  const [loaded, ultrafast] = yield* Effect.all(
    [
      loadCardContext({ circle: opened.right, postId, sources: settings.sources }),
      structuringUltrafast(opened.right.organizationId),
    ],
    { concurrency: 2 },
  );

  if (Either.isLeft(loaded)) return skipped(loaded.left);

  const context = loaded.right;
  const environment = { context, requestKey, nowMs, ultrafast };
  const visible = settings.visibility === "visible";
  const deferredAskAtMs = deferredSignalAskAtMs(settledAskOptions(environment));
  const statusPlanned =
    !settings.statusGate ||
    needsStatusModel({ acted: context.asks.acted, heardThroughMs: context.lastStatusHeardMs });
  const settledPlanned = Option.isSome(settledAsk(settledAskOptions(environment)));
  const modelsPlanned = statusPlanned || settledPlanned;

  const byRules = resolveCardStatus({
    context,
    status: Option.none(),
    agreement: Option.none(),
    verdict: Option.none(),
    nowMs,
  });
  const rulesFirst =
    modelsPlanned &&
    visible &&
    Option.exists(byRules.change, ({ from }) => !(settledPlanned && from === "agreed"));
  const rulesWrite = yield* Effect.if(rulesFirst, {
    onTrue: () =>
      writeCardState({
        context,
        requestKey,
        resolved: byRules,
        outputs: NO_MODEL_OUTPUTS,
        revision: Option.none(),
        fromPhase: context.state.phase,
      }).pipe(Effect.map(Option.some)),
    onFalse: () => Effect.succeed(Option.none()),
  });
  const rulesAtMs = yield* Clock.currentTimeMillis;

  const [status, settled] = yield* Effect.all(
    [
      Effect.transposeMapOption(
        Option.liftPredicate(environment, () => statusPlanned),
        runStatusTask,
      ),
      runSettledTask(environment),
      writeMessageActLog({ teamId, path: "status", acts: statusActsOf(context.asks.acted) }),
    ],
    { concurrency: 3 },
  );
  const settledAnswer = settledVerdict({
    acted: context.asks.acted,
    state: context.state,
    cleared: context.agreementCleared,
    messages: context.messages,
    settled: Option.map(settled, ({ ask, logged }) => ({ ask, output: validOutput(logged) })),
  });
  const secondKey = yield* Effect.transposeMapOption(settledAnswer.agreement, ({ candidate }) =>
    checkAgreementWithJev({
      candidate,
      messages: context.messages,
      people: context.people,
      teamId,
    }),
  );
  const { agreement, verdict } = gateOnSecondKey({
    ...settledAnswer,
    passed: Option.map(secondKey, ({ outcome }) => outcome === "accepted"),
  });
  const modelsAtMs = yield* Clock.currentTimeMillis;
  const statusOutput = Option.flatMap(status, validOutput);
  const resolved =
    Option.isNone(status) && Option.isNone(settled)
      ? byRules
      : resolveCardStatus({ context, status: statusOutput, agreement, verdict, nowMs });
  const runs: ReadonlyArray<LoggedCardRun<unknown>> = [
    ...Option.toArray(status),
    ...Option.toArray(Option.map(settled, ({ logged }) => ({ ...logged, secondKey }))),
  ];
  const outputs: StateModelOutputs = {
    status: statusOutput,
    settled: Option.flatMap(settled, ({ logged }) => validOutput(logged)),
    agreement,
    secondKey,
    trigger: Option.map(settled, ({ ask }) => ask.trigger),
    runs,
  };
  const revision = context.state.revision + 1;
  const writes =
    Array.isNonEmptyReadonlyArray(runs) ||
    context.openQuestionsChanged ||
    (Option.isSome(resolved.change) && Option.isNone(rulesWrite));

  yield* writeCardTaskLogRows(
    Array.flatMap(runs, (logged) => cardTaskRows({ teamId, postId, requestKey, revision }, logged)),
  );
  yield* Effect.annotateCurrentSpan({
    "circle_chat.latency.wait_ms": Math.max(
      0,
      nowMs - Date.parse(Array.lastNonEmpty(context.messages).createdAt),
    ),
    "circle_chat.latency.rules_ms": rulesAtMs - nowMs,
    "circle_chat.latency.model_ms": modelsAtMs - rulesAtMs,
    "circle_chat.state.status_model": Option.isSome(status),
    "circle_chat.state.settled_model": Option.isSome(settled),
    "circle_chat.state.rules_write": Option.isSome(rulesWrite),
  });

  if (!(writes && visible)) {
    return {
      _tag: "Refreshed",
      revision: context.state.revision,
      applied: false,
      phaseChanged: Option.exists(rulesWrite, ({ phaseChanged }) => phaseChanged),
      modelled: Array.isNonEmptyReadonlyArray(runs),
      deferredAskAtMs,
    } satisfies CardStateResult;
  }

  const written = yield* writeCardState({
    context,
    requestKey,
    resolved,
    outputs,
    revision: Option.some(revision),
    fromPhase: Option.getOrElse(
      Option.flatMap(rulesWrite, ({ to }) => to),
      () => context.state.phase,
    ),
  });

  return {
    _tag: "Refreshed",
    revision,
    applied: written.cardApplied,
    phaseChanged:
      written.phaseChanged || Option.exists(rulesWrite, ({ phaseChanged }) => phaseChanged),
    modelled: Array.isNonEmptyReadonlyArray(runs),
    deferredAskAtMs,
  } satisfies CardStateResult;
});

export const runCardState = (options: RunCardRefreshOptions) =>
  withCardLock(options.postId, refreshState(options)).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () =>
          Effect.logWarning("A card state pass found the card busy; the pass holding it runs on", {
            postId: options.postId,
          }).pipe(Effect.as(skipped("busy"))),
        onSome: Effect.succeed,
      }),
    ),
  );
