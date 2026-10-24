import type { ConversationStatusTurn, StatusTarget } from "./types.ts";
import { PrismaService, teamAccessibleBy } from "@reintersect/database";
import { Array, Effect, Either, Match, Option, pipe } from "effect";
import { TargetRefusal } from "./types.ts";

interface LoadStatusTargetOptions {
  readonly turn: ConversationStatusTurn;
  readonly member: { readonly memberId: string; readonly userId: string; readonly orgId: string };
  readonly postId: string;
}

export const loadStatusTarget = Effect.fn("circleAgent.conversationStatus.target")(function* ({
  turn,
  member,
  postId,
}: LoadStatusTargetOptions) {
  const db = yield* PrismaService;

  const card = yield* db.conversationCard.findFirst({
    where: {
      id: postId,
      post: { mergedIntoPostId: null },
      team: teamAccessibleBy({
        memberId: member.memberId,
        userId: member.userId,
        orgId: turn.organizationId,
      }),
    },
    select: {
      teamId: true,
      titleText: true,
      post: { select: { currentDecisionId: true } },
      team: { select: { name: true } },
    },
  });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.status_target_found": card !== null,
    "circle_agent.status_target_here": card?.teamId === turn.circleId,
  });

  return pipe(
    Option.fromNullable(card),
    Either.fromOption(() => TargetRefusal.NotFound()),
    Either.flatMap((found) =>
      Match.value(found.teamId).pipe(
        Match.when(
          (teamId) => teamId === turn.circleId,
          (): Either.Either<StatusTarget, TargetRefusal> =>
            Either.right({
              postId,
              title: found.titleText,
              hasDecision: found.post.currentDecisionId !== null,
            }),
        ),
        Match.when(
          (teamId) => Array.contains(turn.allowedCircleIds, teamId),
          (): Either.Either<StatusTarget, TargetRefusal> =>
            Either.left(TargetRefusal.OtherCircle({ circleName: found.team.name })),
        ),
        Match.orElse(
          (): Either.Either<StatusTarget, TargetRefusal> => Either.left(TargetRefusal.NotFound()),
        ),
      ),
    ),
  );
});
