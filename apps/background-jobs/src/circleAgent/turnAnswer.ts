import type { CircleAgentTurnEnding, CircleAgentTurnResult } from "./turnOutcomeTypes";
import type {
  CircleAgentClaimedTurn,
  CircleAgentLoadedContext,
  CircleAgentModelRouteResolution,
  CircleAgentTurnSummary,
} from "./turnRunTypes";
import { Effect, Either, Option } from "effect";
import { routeAcceptsImages } from "./model";
import { carryOutTurn } from "./turnOutcome";
import { CircleAgentTurnSteps } from "./turnRunTypes";
import { listActions, persistPlan } from "./turnState";
import { movedEnding, planForEnding, runModelTurn } from "./turnSteps";
import { agentTypingScope, withAgentTyping } from "./typing";

const ACCESS_LOST: CircleAgentTurnSummary = {
  outcome: "failed",
  failureReason: Option.some("access_lost"),
  run: Option.none(),
  model: Option.none(),
  connectionsAvailable: false,
};

interface CarryOutOptions {
  readonly turn: CircleAgentClaimedTurn;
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
  readonly turn: CircleAgentClaimedTurn;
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
  readonly turn: CircleAgentClaimedTurn;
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
  readonly turn: CircleAgentClaimedTurn;
  readonly ending: CircleAgentTurnEnding;
}

export const answerSettled = Effect.fn("circleAgent.turn.answerSettled")(function* ({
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

export const answerFresh = Effect.fn("circleAgent.turn.answerFresh")(function* (
  turn: CircleAgentClaimedTurn,
) {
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
