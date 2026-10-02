import type { CircleAgentTurnStatus } from "@reintersect/database/generatedClient";
import type { CircleAgentCheckBackPayload } from "./checkBackTypes";
import type { CircleAgentTurnResult } from "./turnOutcomeTypes";
import type {
  CircleAgentLoadedContext,
  CircleAgentModelRouteResolution,
  CircleAgentTurnPayload,
  CircleAgentTurnSummary,
} from "./turnRunTypes";
import type { CircleAgentPlan, ClaimTurnOptions } from "./turnState";
import type { CircleAgentSource } from "./turnTypes";
import { Clock, Effect, Either, Option } from "effect";
import { CIRCLE_AGENT_JOB_TIMEOUT } from "./bounds";
import { circleAgentCheckBackSourceKey } from "./checkBackTypes";
import { routeAcceptsImages } from "./model";
import { holdCircleAgentThreadLock } from "./threadLock";
import { recordCircleAgentTurnAnalytics } from "./turnAnalytics";
import { carryOutTurn } from "./turnOutcome";
import { CircleAgentTurnEnding } from "./turnOutcomeTypes";
import { CircleAgentTurnPath, CircleAgentTurnSteps } from "./turnRunTypes";
import {
  circleAgentSourceKey,
  claimTurn,
  completeTurn,
  findCheckBack,
  hasNewerTurnInThread,
  listActions,
  persistPlan,
  readTurnState,
} from "./turnState";
import { endingFromPlan, movedEnding, planForEnding, runModelTurn } from "./turnSteps";
import { agentTypingScope, withAgentTyping } from "./typing";

type ClaimedTurn = Effect.Effect.Success<ReturnType<typeof claimTurn>>;

const SUPERSEDED: CircleAgentTurnSummary = {
  outcome: "superseded",
  failureReason: Option.none(),
  run: Option.none(),
  model: Option.none(),
  connectionsAvailable: false,
};

const ACCESS_LOST: CircleAgentTurnSummary = {
  outcome: "failed",
  failureReason: Option.some("access_lost"),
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
  readonly turn: ClaimedTurn;
  readonly status: CircleAgentTurnStatus;
  readonly plan: Option.Option<CircleAgentPlan>;
}

const chooseTurnPath = Effect.fn("circleAgent.turn.path")(function* ({
  turn,
  status,
  plan,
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

  return superseded ? CircleAgentTurnPath.Superseded() : CircleAgentTurnPath.RunModel();
});

interface CarryOutOptions {
  readonly turn: ClaimedTurn;
  readonly context: CircleAgentLoadedContext;
  readonly ending: CircleAgentTurnEnding;
}

const carryOut = Effect.fn("circleAgent.turn.carryOut")(function* ({
  turn,
  context,
  ending,
}: CarryOutOptions) {
  const actions = yield* listActions(turn.id);

  yield* Option.match(planForEnding(ending), {
    onNone: () => Effect.void,
    onSome: (plan) => persistPlan({ turnId: turn.id, plan }),
  });

  return yield* carryOutTurn({ turn, context, ending, actions });
});

const settledSummary = (result: CircleAgentTurnResult): CircleAgentTurnSummary => ({
  ...result,
  model: Option.none(),
  connectionsAvailable: false,
});

interface AnswerWithModelOptions {
  readonly turn: ClaimedTurn;
  readonly context: CircleAgentLoadedContext;
  readonly route: CircleAgentModelRouteResolution;
}

const answerWithModel = Effect.fn("circleAgent.turn.answerWithModel")(
  function* ({ turn, context, route }: AnswerWithModelOptions) {
    const modelTurn = yield* runModelTurn({ turn, context, route });
    const result = yield* carryOut({ turn, context, ending: modelTurn.ending });

    return {
      ...result,
      model: modelTurn.model,
      connectionsAvailable: modelTurn.connectionsAvailable,
    } satisfies CircleAgentTurnSummary;
  },
  (effect, { turn }) =>
    withAgentTyping({
      scope: agentTypingScope(turn),
      orgId: turn.organizationId,
      turnId: turn.id,
    })(effect),
);

interface LoadTurnContextOptions {
  readonly turn: ClaimedTurn;
  readonly acceptsImages: boolean;
}

const loadTurnContext = Effect.fn("circleAgent.turn.context")(function* ({
  turn,
  acceptsImages,
}: LoadTurnContextOptions) {
  const steps = yield* CircleAgentTurnSteps;

  return yield* steps.loadContext({ turn, acceptsImages }).pipe(
    Effect.map(Option.some),
    Effect.catchTag("CircleAgentAccessLostError", () =>
      Effect.succeed(Option.none<CircleAgentLoadedContext>()),
    ),
  );
});

interface AnswerSettledOptions {
  readonly turn: ClaimedTurn;
  readonly ending: CircleAgentTurnEnding;
}

const answerSettled = Effect.fn("circleAgent.turn.answerSettled")(function* ({
  turn,
  ending,
}: AnswerSettledOptions) {
  const context = yield* loadTurnContext({ turn, acceptsImages: false });

  return yield* Option.match(context, {
    onNone: () => Effect.succeed(ACCESS_LOST),
    onSome: (loaded) =>
      carryOut({ turn, context: loaded, ending }).pipe(Effect.map(settledSummary)),
  });
});

const answerFresh = Effect.fn("circleAgent.turn.answerFresh")(function* (turn: ClaimedTurn) {
  const steps = yield* CircleAgentTurnSteps;

  const route = yield* steps
    .resolveModel({
      userId: turn.triggeredByMember.userId,
      memberId: turn.triggeredByMemberId,
      organizationId: turn.organizationId,
    })
    .pipe(
      Effect.map((resolved): CircleAgentModelRouteResolution => Either.right(resolved)),
      Effect.catchTag("CircleAgentModelUnavailableError", (error) =>
        Effect.succeed<CircleAgentModelRouteResolution>(Either.left(error)),
      ),
    );

  const context = yield* loadTurnContext({
    turn,
    acceptsImages: Option.exists(Either.getRight(route), routeAcceptsImages),
  });

  return yield* Option.match(context, {
    onNone: () => Effect.succeed(ACCESS_LOST),
    onSome: (loaded) =>
      Option.match(movedEnding(loaded), {
        onSome: (ending) =>
          carryOut({ turn, context: loaded, ending }).pipe(Effect.map(settledSummary)),
        onNone: () => answerWithModel({ turn, context: loaded, route }),
      }),
  });
});

interface LockedTurnOptions {
  readonly turn: ClaimedTurn;
  readonly circleId: string;
  readonly startedAt: number;
}

const runLockedTurn = Effect.fn("circleAgent.turn.locked")(function* ({
  turn,
  circleId,
  startedAt,
}: LockedTurnOptions) {
  yield* holdCircleAgentThreadLock({ postId: turn.postId, threadRootId: turn.threadRootId });

  const state = yield* readTurnState(turn.id);
  const open = Option.filter(state, ({ status }) => status !== "completed");

  if (Option.isNone(open)) return;

  const path = yield* chooseTurnPath({ turn, ...open.value });
  const summary = yield* CircleAgentTurnPath.$match(path, {
    Superseded: () => Effect.succeed(SUPERSEDED),
    Settled: ({ ending }) => answerSettled({ turn, ending }),
    ReplayPlan: ({ plan }) => answerSettled({ turn, ending: endingFromPlan(plan) }),
    RunModel: () => answerFresh(turn),
  });

  yield* completeTurn({ turnId: turn.id, outcome: summary.outcome });
  yield* recordCircleAgentTurnAnalytics({ turn, circleId, summary, startedAt });
});

interface RunClaimedTurnOptions {
  readonly claim: ClaimTurnOptions;
  readonly circleId: string;
  readonly startedAt: number;
}

const runClaimedTurn = Effect.fn("circleAgent.turn.claimed")(function* ({
  claim,
  circleId,
  startedAt,
}: RunClaimedTurnOptions) {
  const turn = yield* claimTurn(claim);

  if (turn.status === "completed") return;

  yield* runLockedTurn({ turn, circleId, startedAt }).pipe(Effect.scoped);
});

export const runCircleAgentTurn = Effect.fn("circleAgent.turn")(function* (
  payload: CircleAgentTurnPayload,
) {
  const steps = yield* CircleAgentTurnSteps;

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
  });
}, Effect.timeout(CIRCLE_AGENT_JOB_TIMEOUT));

export const runCircleAgentCheckBackTurn = Effect.fn("circleAgent.checkBackTurn")(function* ({
  checkBackId,
}: CircleAgentCheckBackPayload) {
  const startedAt = yield* Clock.currentTimeMillis;
  const checkBack = yield* findCheckBack(checkBackId);

  yield* Effect.annotateCurrentSpan({
    "circle_agent.check_back_id": checkBackId,
    "circle_agent.check_back_found": Option.isSome(checkBack),
  });

  if (Option.isNone(checkBack)) return;

  const { circleId, ...row } = checkBack.value;

  yield* runClaimedTurn({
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
  });
}, Effect.timeout(CIRCLE_AGENT_JOB_TIMEOUT));
