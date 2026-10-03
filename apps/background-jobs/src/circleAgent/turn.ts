import type { CircleAgentTurnStatus } from "@reintersect/database/generatedClient";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import type { CircleAgentCheckBackPayload } from "./checkBackTypes";
import type {
  CircleAgentClaimedTurn,
  CircleAgentTurnPayload,
  CircleAgentTurnProgress,
  CircleAgentTurnSummary,
} from "./turnRunTypes";
import type { CircleAgentPlan, ClaimTurnOptions } from "./turnState";
import type { CircleAgentSource } from "./turnTypes";
import { Clock, Duration, Effect, Option } from "effect";
import { CircleAgentCheckBackScheduling, circleAgentCheckBackSourceKey } from "./checkBackTypes";
import { CircleAgentScheduling } from "./scheduling";
import {
  CIRCLE_AGENT_THREAD_WAIT_LIMIT,
  CircleAgentThreadBusyError,
  holdCircleAgentThreadLock,
} from "./threadLock";
import { recordCircleAgentTurnAnalytics } from "./turnAnalytics";
import { answerFresh, answerSettled } from "./turnAnswer";
import { CircleAgentTurnEnding } from "./turnOutcomeTypes";
import { CircleAgentTurnPath, CircleAgentTurnSteps } from "./turnRunTypes";
import {
  circleAgentSourceKey,
  claimTurn,
  completeTurn,
  findCheckBack,
  hasEarlierWaitingTurnInThread,
  hasNewerTurnInThread,
  readTurnState,
} from "./turnState";
import { endingFromPlan } from "./turnSteps";

const SUPERSEDED: CircleAgentTurnSummary = {
  outcome: "superseded",
  failureReason: Option.none(),
  run: Option.none(),
  model: Option.none(),
  connectionsAvailable: false,
};

const turnSource = ({ postId, sourceReplyId }: CircleAgentTurnPayload) =>
  Option.match(Option.fromNullable(sourceReplyId), {
    onNone: (): CircleAgentSource => ({ kind: "post", postId }),
    onSome: (replyId): CircleAgentSource => ({ kind: "reply", replyId }),
  });

interface ChooseTurnPathOptions {
  readonly turn: CircleAgentClaimedTurn;
  readonly status: CircleAgentTurnStatus;
  readonly plan: Option.Option<CircleAgentPlan>;
  readonly threadBusy: boolean;
}

const chooseTurnPath = Effect.fn("circleAgent.turn.path")(function* ({
  turn,
  status,
  plan,
  threadBusy,
}: ChooseTurnPathOptions) {
  const steps = yield* CircleAgentTurnSteps;

  if (status === "acting") {
    return Option.match(plan, {
      onNone: () => CircleAgentTurnPath.Settled({ ending: CircleAgentTurnEnding.Recovered() }),
      onSome: (stored) => CircleAgentTurnPath.ReplayPlan({ plan: stored }),
    });
  }

  if (yield* steps.agentsPaused) {
    return CircleAgentTurnPath.Settled({ ending: CircleAgentTurnEnding.Paused() });
  }

  const superseded =
    turn.trigger === "implicit" &&
    (yield* hasNewerTurnInThread({
      turnId: turn.id,
      postId: turn.postId,
      threadRootId: turn.threadRootId,
      triggeredByMemberId: turn.triggeredByMemberId,
      createdAt: turn.createdAt,
    }));

  if (superseded) return CircleAgentTurnPath.Superseded();

  return threadBusy
    ? CircleAgentTurnPath.Settled({ ending: CircleAgentTurnEnding.ThreadBusy() })
    : CircleAgentTurnPath.RunModel();
});

interface ThreadTurnOptions {
  readonly turn: CircleAgentClaimedTurn;
  readonly circleId: string;
  readonly startedAt: number;
}

interface SettleTurnOptions extends ThreadTurnOptions {
  readonly threadBusy: boolean;
}

const settleTurn = Effect.fn("circleAgent.turn.settle")(function* ({
  turn,
  circleId,
  startedAt,
  threadBusy,
}: SettleTurnOptions) {
  const state = yield* readTurnState(turn.id);
  const open = Option.filter(state, ({ status }) => status !== "completed");

  if (Option.isNone(open)) return;

  const path = yield* chooseTurnPath({ turn, threadBusy, ...open.value });
  const summary = yield* CircleAgentTurnPath.$match(path, {
    Superseded: () => Effect.succeed(SUPERSEDED),
    Settled: ({ ending }) => answerSettled({ turn, ending }),
    ReplayPlan: ({ plan }) => answerSettled({ turn, ending: endingFromPlan(plan) }),
    RunModel: () => answerFresh(turn),
  });

  yield* completeTurn({ turnId: turn.id, outcome: summary.outcome });
  yield* recordCircleAgentTurnAnalytics({ turn, circleId, summary, startedAt });
});

const runLockedTurn = Effect.fn("circleAgent.turn.locked")(function* (options: ThreadTurnOptions) {
  const thread = { postId: options.turn.postId, threadRootId: options.turn.threadRootId };

  const queuedBehindEarlierTurn = yield* hasEarlierWaitingTurnInThread({
    ...thread,
    turnId: options.turn.id,
    createdAt: options.turn.createdAt,
  });

  if (queuedBehindEarlierTurn) return yield* new CircleAgentThreadBusyError(thread);

  yield* holdCircleAgentThreadLock(thread);
  yield* settleTurn({ ...options, threadBusy: false });
});

type RetryTurnLater = (waitKey: string) => Effect.Effect<void, AddJobError | GetQueueError>;

interface WaitForThreadOptions extends ThreadTurnOptions {
  readonly retryLater: RetryTurnLater;
}

const waitForThread = Effect.fn("circleAgent.turn.waitForThread")(function* ({
  retryLater,
  ...options
}: WaitForThreadOptions) {
  const now = yield* Clock.currentTimeMillis;
  const { id, createdAt, sourceKey, attempts } = options.turn;
  const waitedMs = now - createdAt.getTime();
  const givingUp = waitedMs >= Duration.toMillis(CIRCLE_AGENT_THREAD_WAIT_LIMIT);

  yield* Effect.annotateCurrentSpan({
    "circle_agent.turn_id": id,
    "circle_agent.thread_waited_ms": waitedMs,
    "circle_agent.thread_wait_given_up": givingUp,
  });

  return yield* Effect.if(givingUp, {
    onTrue: () =>
      Effect.logWarning("Gave up waiting for a busy circle agent thread", { turnId: id }).pipe(
        Effect.andThen(settleTurn({ ...options, threadBusy: true })),
        Effect.as<CircleAgentTurnProgress>("settled"),
      ),
    onFalse: () =>
      retryLater(`${sourceKey}-wait-${attempts}`).pipe(
        Effect.as<CircleAgentTurnProgress>("waiting"),
      ),
  });
});

interface RunClaimedTurnOptions {
  readonly claim: ClaimTurnOptions;
  readonly circleId: string;
  readonly startedAt: number;
  readonly retryLater: RetryTurnLater;
}

const runClaimedTurn = Effect.fn("circleAgent.turn.claimed")(function* ({
  claim,
  retryLater,
  ...options
}: RunClaimedTurnOptions) {
  const turn = yield* claimTurn(claim);

  if (turn.status === "completed") return "settled" as const;

  return yield* runLockedTurn({ turn, ...options }).pipe(
    Effect.scoped,
    Effect.as<CircleAgentTurnProgress>("settled"),
    Effect.catchTag("CircleAgentThreadBusyError", () =>
      waitForThread({ turn, ...options, retryLater }),
    ),
  );
});

export const runCircleAgentTurn = Effect.fn("circleAgent.turn")(function* (
  payload: CircleAgentTurnPayload,
) {
  const steps = yield* CircleAgentTurnSteps;
  const scheduling = yield* CircleAgentScheduling;

  const startedAt = yield* Clock.currentTimeMillis;
  const workspace = yield* steps.findWorkspace(payload.postId);

  if (Option.isNone(workspace)) return;

  yield* runClaimedTurn({
    claim: {
      sourceKey: circleAgentSourceKey(turnSource(payload)),
      organizationId: workspace.value.organizationId,
      postId: payload.postId,
      sourceReplyId: payload.sourceReplyId,
      threadRootId: payload.repliesToId,
      triggeredByMemberId: payload.triggeredByMemberId,
      trigger: payload.mode,
    },
    circleId: workspace.value.circleId,
    startedAt,
    retryLater: (waitKey) => scheduling.scheduleTurnAfterBusyThread({ payload, waitKey }),
  });
});

export const runCircleAgentCheckBackTurn = Effect.fn("circleAgent.checkBackTurn")(function* ({
  checkBackId,
}: CircleAgentCheckBackPayload) {
  const scheduling = yield* CircleAgentCheckBackScheduling;

  const startedAt = yield* Clock.currentTimeMillis;
  const checkBack = yield* findCheckBack(checkBackId);

  yield* Effect.annotateCurrentSpan({
    "circle_agent.check_back_id": checkBackId,
    "circle_agent.check_back_found": Option.isSome(checkBack),
  });

  if (Option.isNone(checkBack)) return "settled" as const;

  const { circleId, ...row } = checkBack.value;

  return yield* runClaimedTurn({
    claim: {
      sourceKey: circleAgentCheckBackSourceKey(checkBackId),
      organizationId: row.organizationId,
      postId: row.postId,
      sourceReplyId: row.promiseReplyId,
      threadRootId: row.threadRootId,
      triggeredByMemberId: row.requestedByMemberId,
      trigger: "checkBack",
    },
    circleId,
    startedAt,
    retryLater: (waitKey) => scheduling.scheduleCheckBackAfterBusyThread({ checkBackId, waitKey }),
  });
});
