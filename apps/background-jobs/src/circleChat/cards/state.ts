import type { OpenExternalWait } from "#circleChat/cards/externalWaits";
import type { ResolvedCardStatus } from "#circleChat/cards/resolve";
import type { StateModelOutputs } from "#circleChat/cards/stateWrite";
import type { LoggedCardRun } from "#circleChat/cards/tasks";
import type { CardStateResult, RunCardRefreshOptions } from "#circleChat/cards/types";
import {
  deferredSignalAskAtMs,
  isChatWorkPhase,
  keptAgreementAtMs,
  phaseOfStatus,
  settledAsk,
} from "@reintersect/chat-structuring/status";
import { Array, Clock, Effect, Either, HashSet, Option } from "effect";
import { statusActsOf, writeMessageActLog } from "#circleChat/actLog";
import {
  needsRelayCheck,
  relayedWaits,
  resolveRelayedWaits,
} from "#circleChat/cards/externalRelay";
import { holdResolvedForExternalWaits } from "#circleChat/cards/externalWaits";
import { needsStatusModel, waitedOnReplies } from "#circleChat/cards/gates";
import { settledVerdict } from "#circleChat/cards/inference";
import { loadCardContext } from "#circleChat/cards/load";
import { withCardLock } from "#circleChat/cards/lock";
import { writeCardTaskLogRows } from "#circleChat/cards/log";
import { cardTaskRows } from "#circleChat/cards/logRows";
import { resolveCardStatus } from "#circleChat/cards/resolve";
import { NO_MODEL_OUTPUTS, writeCardState } from "#circleChat/cards/stateWrite";
import { loadDoingSaidInChat } from "#circleChat/cards/status";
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
  const cued =
    !settings.statusGate ||
    needsStatusModel({
      acted: context.asks.acted,
      heardThroughMs: context.lastStatusHeardMs,
      reactions: context.timedReactions,
    }) ||
    needsRelayCheck({
      messages: context.messages,
      heardThroughMs: context.lastStatusHeardMs,
      waits: context.externalWaits,
    });
  const closingReplies = Option.filter(
    waitedOnReplies({
      acted: context.asks.acted,
      heardThroughMs: context.lastStatusHeardMs,
      waitingOn: context.state.waitingOn,
      messageCount: context.card.messageCount,
    }),
    () => !cued,
  );
  const onlyClosesRequest = Option.isSome(closingReplies);
  const statusPlanned = cued || onlyClosesRequest;
  const settledPlanned = Option.isSome(settledAsk(settledAskOptions(environment)));
  const modelsPlanned = statusPlanned || settledPlanned;

  const saidInChat = yield* Effect.if(
    context.state.phase === "doing" && context.state.phaseSource === "machine",
    { onTrue: () => loadDoingSaidInChat(postId), onFalse: () => Effect.succeed(false) },
  );
  const holdExternal = (resolution: ResolvedCardStatus, waits: ReadonlyArray<OpenExternalWait>) =>
    holdResolvedForExternalWaits({
      resolved: resolution,
      state: context.state,
      waits,
      agreed: Option.isSome(
        keptAgreementAtMs({
          acted: context.asks.acted,
          state: context.state,
          cleared: context.agreementCleared,
          verdict: Option.none(),
        }),
      ),
      nowMs,
    });
  const byRules = holdExternal(
    resolveCardStatus({
      context,
      status: Option.none(),
      agreement: Option.none(),
      verdict: Option.none(),
      nowMs,
      saidInChat,
    }),
    context.externalWaits,
  );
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
        (planned) => runStatusTask(planned, closingReplies),
      ),
      runSettledTask(environment),
      writeMessageActLog({ teamId, path: "status", acts: statusActsOf(context.asks.acted) }),
    ],
    { concurrency: 3 },
  );
  const settledOutput = Option.flatMap(settled, ({ logged }) => validOutput(logged));
  const { agreement, verdict } = settledVerdict({
    acted: context.asks.acted,
    state: context.state,
    cleared: context.agreementCleared,
    output: settledOutput,
    reactions: context.timedReactions,
  });
  const modelsAtMs = yield* Clock.currentTimeMillis;
  const statusOutput = Option.flatMap(status, validOutput);
  const relayed = relayedWaits({
    output: statusOutput,
    waits: context.externalWaits,
    messages: context.messages,
  });
  const relayedIds = HashSet.fromIterable(Array.map(relayed, ({ wait }) => wait.id));

  yield* resolveRelayedWaits({ context, relayed }).pipe(Effect.when(() => visible));

  const resolved =
    Option.isNone(status) && Option.isNone(settled)
      ? byRules
      : holdExternal(
          resolveCardStatus({
            context,
            status: statusOutput,
            agreement,
            verdict,
            nowMs,
            saidInChat,
            closingReplies,
          }),
          Array.filter(context.externalWaits, ({ id }) => !HashSet.has(relayedIds, id)),
        );
  const landedPhase = Option.match(resolved.change, {
    onNone: () => context.state.phase,
    onSome: ({ to }) => to,
  });
  const refusedWork = Option.filter(
    Option.flatMap(statusOutput, ({ statusId }) => phaseOfStatus(context.statusSet, statusId)),
    (phase) => isChatWorkPhase(phase) && phase !== landedPhase,
  );
  const runs: ReadonlyArray<LoggedCardRun<unknown>> = [
    ...Option.toArray(status),
    ...Option.toArray(Option.map(settled, ({ logged }) => logged)),
  ];
  const outputs: StateModelOutputs = {
    status: statusOutput,
    settled: settledOutput,
    agreement,
    trigger: Option.map(settled, ({ ask }) => ask.trigger),
    runs,
  };
  const revision = context.state.revision + 1;
  const writes =
    Array.isNonEmptyReadonlyArray(runs) ||
    context.openQuestionsChanged ||
    context.engagedChanged ||
    (Option.isSome(resolved.change) && Option.isNone(rulesWrite));

  yield* writeCardTaskLogRows(
    Array.flatMap(runs, (logged) => cardTaskRows({ teamId, postId, requestKey, revision }, logged)),
  );
  yield* Effect.transposeMapOption(refusedWork, (proposed) =>
    Effect.logInfo("A done or doing status answer didn't move the conversation", {
      postId,
      requestKey,
      proposed,
      landed: landedPhase,
      cardPhase: context.state.phase,
      cardPhaseSource: context.state.phaseSource,
      doingSaidInChat: saidInChat,
      onlyClosesRequest,
    }),
  );
  yield* Effect.annotateCurrentSpan({
    "circle_chat.latency.wait_ms": Math.max(
      0,
      nowMs - Date.parse(Array.lastNonEmpty(context.messages).createdAt),
    ),
    "circle_chat.latency.rules_ms": rulesAtMs - nowMs,
    "circle_chat.latency.model_ms": modelsAtMs - rulesAtMs,
    "circle_chat.state.status_model": Option.isSome(status),
    "circle_chat.state.status_closes_request_only": onlyClosesRequest,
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
