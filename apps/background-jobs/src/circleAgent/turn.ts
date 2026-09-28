import type { CircleAgentTurnStatus } from "@reintersect/database/generatedClient";
import type { CircleAgentTurnResult } from "./turnOutcomeTypes";
import type {
  CircleAgentLoadedContext,
  CircleAgentTurnPayload,
  CircleAgentTurnSummary,
} from "./turnRunTypes";
import type { CircleAgentPlan } from "./turnState";
import type { CircleAgentSource } from "./turnTypes";
import { Clock, Effect, Option } from "effect";
import { CIRCLE_AGENT_JOB_TIMEOUT } from "./bounds";
import { holdCircleAgentThreadLock } from "./threadLock";
import { recordCircleAgentTurnAnalytics } from "./turnAnalytics";
import { carryOutTurn } from "./turnOutcome";
import { CircleAgentTurnEnding } from "./turnOutcomeTypes";
import { CircleAgentTurnPath, CircleAgentTurnSteps } from "./turnRunTypes";
import {
  circleAgentSourceKey,
  claimTurn,
  completeTurn,
  hasNewerTurnInThread,
  listActions,
  persistPlan,
  readTurnState,
} from "./turnState";
import { endingFromPlan, planForEnding, runModelTurn } from "./turnSteps";
import { agentTypingScope, withAgentTyping } from "./typing";

type ClaimedTurn = Effect.Effect.Success<ReturnType<typeof claimTurn>>;

const SUPERSEDED: CircleAgentTurnSummary = {
  outcome: "superseded",
  failureReason: Option.none(),
  model: Option.none(),
  connectionsAvailable: false,
};

const ACCESS_LOST: CircleAgentTurnSummary = {
  outcome: "failed",
  failureReason: Option.some("access_lost"),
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

interface AnswerOptions {
  readonly turn: ClaimedTurn;
  readonly context: CircleAgentLoadedContext;
}

const answerWithModel = Effect.fn("circleAgent.turn.answerWithModel")(
  function* ({ turn, context }: AnswerOptions) {
    const modelTurn = yield* runModelTurn({ turn, context });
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

interface AnswerTurnOptions {
  readonly turn: ClaimedTurn;
  readonly settled: Option.Option<CircleAgentTurnEnding>;
}

const answerTurn = Effect.fn("circleAgent.turn.answer")(function* ({
  turn,
  settled,
}: AnswerTurnOptions) {
  const steps = yield* CircleAgentTurnSteps;

  const context = yield* steps.loadContext({ turn }).pipe(
    Effect.map(Option.some),
    Effect.catchTag("CircleAgentAccessLostError", () =>
      Effect.succeed(Option.none<CircleAgentLoadedContext>()),
    ),
  );

  return yield* Option.match(context, {
    onNone: () => Effect.succeed(ACCESS_LOST),
    onSome: (loaded) =>
      Option.match(settled, {
        onNone: () => answerWithModel({ turn, context: loaded }),
        onSome: (ending) =>
          carryOut({ turn, context: loaded, ending }).pipe(Effect.map(settledSummary)),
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
    Settled: ({ ending }) => answerTurn({ turn, settled: Option.some(ending) }),
    ReplayPlan: ({ plan }) => answerTurn({ turn, settled: Option.some(endingFromPlan(plan)) }),
    RunModel: () => answerTurn({ turn, settled: Option.none() }),
  });

  yield* completeTurn({ turnId: turn.id, outcome: summary.outcome });
  yield* recordCircleAgentTurnAnalytics({ turn, circleId, summary, startedAt });
});

export const runCircleAgentTurn = Effect.fn("circleAgent.turn")(function* (
  payload: CircleAgentTurnPayload,
) {
  const steps = yield* CircleAgentTurnSteps;

  const startedAt = yield* Clock.currentTimeMillis;
  const workspace = yield* steps.findWorkspace(payload.postId);

  if (Option.isNone(workspace)) return;

  const turn = yield* claimTurn({
    sourceKey: circleAgentSourceKey(turnSource(payload)),
    organizationId: workspace.value.organizationId,
    postId: payload.postId,
    sourceReplyId: payload.sourceReplyId,
    threadRootId: payload.repliesToId,
    triggeredByMemberId: payload.triggeredByMemberId,
    trigger: payload.mode,
  });

  if (turn.status === "completed") return;

  yield* runLockedTurn({ turn, circleId: workspace.value.circleId, startedAt }).pipe(Effect.scoped);
}, Effect.timeout(CIRCLE_AGENT_JOB_TIMEOUT));
