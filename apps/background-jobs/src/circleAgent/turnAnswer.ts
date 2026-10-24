import type { FiledRequest } from "#circleAgent/conversationStatus/types";
import type { CircleAgentTurnEnding, CircleAgentTurnResult } from "./turnOutcomeTypes";
import type {
  CircleAgentClaimedTurn,
  CircleAgentLoadedContext,
  CircleAgentModelRouteResolution,
  CircleAgentTurnSummary,
} from "./turnRunTypes";
import { PrismaService, teamAccessibleBy } from "@reintersect/database";
import { agentTypingConnectionId } from "@reintersect/effect/services/agentTyping";
import { Effect, Either, Option } from "effect";
import { filedPlacement } from "#circleAgent/conversationStatus/filing";
import { routeAcceptsImages } from "./model";
import { movedEnding, planForEnding } from "./turnEndings";
import { carryOutTurn } from "./turnOutcome";
import { CircleAgentWrites } from "./turnOutcomeTypes";
import { CircleAgentTurnSteps } from "./turnRunTypes";
import { listActions, persistPlan } from "./turnState";
import { memberSubscriptionOf, runModelTurn } from "./turnSteps";
import { agentTypingScopes, withAgentTyping } from "./typing";

const ACCESS_LOST: CircleAgentTurnSummary = {
  outcome: "failed",
  failureReason: Option.some("access_lost"),
  run: Option.none(),
  model: Option.none(),
  connectionsAvailable: false,
};

const placedAt = (turn: CircleAgentClaimedTurn, filed: Option.Option<FiledRequest>) =>
  Option.match(filed, {
    onNone: () => turn,
    onSome: ({ postId, threadRootId }) => ({ ...turn, postId, threadRootId }),
  });

interface CarryOutOptions {
  readonly turn: CircleAgentClaimedTurn;
  readonly context: CircleAgentLoadedContext;
  readonly ending: CircleAgentTurnEnding;
  readonly memberSubscription: boolean;
}

const carryOut = Effect.fn("circleAgent.turn.carryOut")(function* ({
  turn,
  context,
  ending,
  memberSubscription,
}: CarryOutOptions) {
  const writes = yield* CircleAgentWrites;

  const actions = yield* listActions(turn.id);
  const { memberId, userId, orgId } = context.member;

  yield* Option.match(planForEnding(ending), {
    onNone: () => Effect.void,
    onSome: (plan) => persistPlan({ turnId: turn.id, plan }),
  });

  const filed = yield* writes.fileRequest({
    turn,
    member: { memberId, userId, orgId },
    circleId: context.conversation.circle.id,
    actions,
  });

  return yield* carryOutTurn({
    turn: placedAt(turn, filed),
    context,
    ending,
    actions,
    memberSubscription,
  });
});

const settledSummary = (result: CircleAgentTurnResult): CircleAgentTurnSummary => ({
  ...result,
  model: Option.none(),
  connectionsAvailable: false,
});

const findChatTeamId = Effect.fn("circleAgent.turn.chatTeamId")(function* (
  turn: CircleAgentClaimedTurn,
) {
  const db = yield* PrismaService;

  const source = Option.all({
    messageId: Option.fromNullable(turn.sourceReplyId),
    requester: turn.requester,
  });

  return yield* Effect.transposeMapOption(source, ({ messageId, requester }) =>
    db.circleStreamEntry.findFirst({
      where: {
        messageId,
        message: { postId: turn.postId },
        team: {
          ...teamAccessibleBy({ ...requester, orgId: turn.organizationId }),
          posts: { some: { id: turn.postId } },
        },
      },
      select: { teamId: true },
    }),
  ).pipe(
    Effect.map(Option.flatMap((entry) => Option.fromNullable(entry?.teamId))),
    Effect.catchAll((cause) =>
      Effect.logWarning("Showing the agent typing on the conversation only", {
        cause: cause._tag,
      }).pipe(Effect.as(Option.none<string>())),
    ),
  );
});

interface AnswerWithModelOptions {
  readonly turn: CircleAgentClaimedTurn;
  readonly context: CircleAgentLoadedContext;
  readonly route: CircleAgentModelRouteResolution;
}

const answerWithModel = Effect.fn("circleAgent.turn.answerWithModel")(function* ({
  turn,
  context,
  route,
}: AnswerWithModelOptions) {
  const modelTurn = yield* runModelTurn({ turn, context, route });
  const result = yield* carryOut({
    turn,
    context,
    ending: modelTurn.ending,
    memberSubscription: Option.exists(Either.getRight(route), memberSubscriptionOf),
  });

  return {
    ...result,
    model: modelTurn.model,
    connectionsAvailable: modelTurn.connectionsAvailable,
  } satisfies CircleAgentTurnSummary;
});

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
  const actions = yield* listActions(turn.id);
  const filed = yield* filedPlacement({ turn, actions });
  const context = yield* loadTurnContext({ turn: placedAt(turn, filed), acceptsImages: false });

  yield* Effect.annotateCurrentSpan({ "circle_agent.request_filed": Option.isSome(filed) });

  return yield* Option.match(context, {
    onNone: () => Effect.succeed(ACCESS_LOST),
    onSome: (loaded) =>
      carryOut({ turn, context: loaded, ending, memberSubscription: false }).pipe(
        Effect.map(settledSummary),
      ),
  });
});

export const answerFresh = Effect.fn("circleAgent.turn.answerFresh")(
  function* (turn: CircleAgentClaimedTurn) {
    const steps = yield* CircleAgentTurnSteps;

    const route = yield* steps
      .resolveModel({
        organizationId: turn.organizationId,
        requester: turn.requester,
        pool: "first",
      })
      .pipe(
        Effect.map((resolved): CircleAgentModelRouteResolution => Either.right(resolved)),
        Effect.catchTag("CircleAgentModelUnavailableError", (error) =>
          Effect.succeed<CircleAgentModelRouteResolution>(Either.left(error)),
        ),
      );

    const context = yield* loadTurnContext({
      turn,
      acceptsImages: Option.exists(Either.getRight(route), ({ primary }) =>
        routeAcceptsImages(primary),
      ),
    });

    return yield* Option.match(context, {
      onNone: () => Effect.succeed(ACCESS_LOST),
      onSome: (loaded) =>
        Option.match(movedEnding(loaded), {
          onSome: (ending) =>
            carryOut({ turn, context: loaded, ending, memberSubscription: false }).pipe(
              Effect.map(settledSummary),
            ),
          onNone: () => answerWithModel({ turn, context: loaded, route }),
        }),
    });
  },
  (effect, turn) =>
    findChatTeamId(turn).pipe(
      Effect.flatMap((chatTeamId) =>
        withAgentTyping({
          scopes: agentTypingScopes({
            postId: turn.postId,
            threadRootId: turn.threadRootId,
            chatTeamId,
          }),
          orgId: turn.organizationId,
          connectionId: agentTypingConnectionId({
            sourceReplyId: turn.sourceReplyId,
            turnId: turn.id,
          }),
        })(effect),
      ),
    ),
);
