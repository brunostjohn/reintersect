import type { ReintersectApiPrincipal } from "@reintersect/api";
import {
  ReintersectApiCircleNotFoundError,
  ReintersectApiConversationNotFoundError,
  ReintersectApiReplyNotFoundError,
} from "@reintersect/api/errors";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { postCountsSelect } from "@reintersect/database/turnState";
import { Effect, Option } from "effect";
import { internalError, invalidCursor, reintersectApiErrorFields } from "./errors";

export const requireCursor = <Row, Error, Requirements>(
  cursor: string,
  load: Effect.Effect<Row | null, Error, Requirements>,
) =>
  load.pipe(
    Effect.andThen(Option.fromNullable),
    Effect.catchTag("NoSuchElementException", () => Effect.fail(invalidCursor(cursor))),
    Effect.asVoid,
  );

export const loadAccessibleCircle = Effect.fn("reintersectApi.access.circle")(function* (
  slug: string,
  principal: ReintersectApiPrincipal,
) {
  const db = yield* PrismaService;

  return yield* db.team
    .findFirst({
      where: {
        slug,
        orgId: principal.workspaceId,
        teamMembers: { some: { memberId: principal.memberId, disabled: false } },
      },
    })
    .pipe(
      Effect.catchTag("PrismaConnectionError", () =>
        Effect.fail(internalError("The circle could not be loaded.")),
      ),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(
          new ReintersectApiCircleNotFoundError({
            ...reintersectApiErrorFields("The circle does not exist or is not accessible.", [
              "path",
              "slug",
            ]),
            slug,
          }),
        ),
      ),
    );
});

export const loadAccessibleConversation = Effect.fn("reintersectApi.access.conversation")(
  function* (conversationId: string, principal: ReintersectApiPrincipal) {
    const db = yield* PrismaService;

    return yield* db.teamMessageBoardPost
      .findFirst({
        where: {
          id: conversationId,
          team: {
            orgId: principal.workspaceId,
            teamMembers: { some: { memberId: principal.memberId, disabled: false } },
          },
        },
        include: { author: { select: ACTOR_IDENTITY_SELECT }, counts: postCountsSelect.counts },
      })
      .pipe(
        Effect.catchTag("PrismaConnectionError", () =>
          Effect.fail(internalError("The conversation could not be loaded.")),
        ),
        Effect.andThen(Option.fromNullable),
        Effect.catchTag("NoSuchElementException", () =>
          Effect.fail(
            new ReintersectApiConversationNotFoundError({
              ...reintersectApiErrorFields(
                "The conversation does not exist or is not accessible.",
                ["path", "conversationId"],
              ),
              conversationId,
            }),
          ),
        ),
      );
  },
);

export const loadAccessibleReply = Effect.fn("reintersectApi.access.reply")(function* (
  replyId: string,
  principal: ReintersectApiPrincipal,
) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostComment
    .findFirst({
      where: {
        id: replyId,
        post: {
          team: {
            orgId: principal.workspaceId,
            teamMembers: { some: { memberId: principal.memberId, disabled: false } },
          },
        },
      },
      include: { author: { select: ACTOR_IDENTITY_SELECT } },
    })
    .pipe(
      Effect.catchTag("PrismaConnectionError", () =>
        Effect.fail(internalError("The reply could not be loaded.")),
      ),
      Effect.andThen(Option.fromNullable),
      Effect.andThen((reply) =>
        Option.map(Option.fromNullable(reply.postId), (postId) => ({ ...reply, postId })),
      ),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(
          new ReintersectApiReplyNotFoundError({
            ...reintersectApiErrorFields("The reply does not exist or is not accessible.", [
              "path",
              "replyId",
            ]),
            replyId,
          }),
        ),
      ),
    );
});

export const loadAccessibleTopLevelReply = Effect.fn("reintersectApi.access.topLevelReply")(
  function* (replyId: string, principal: ReintersectApiPrincipal) {
    const reply = yield* loadAccessibleReply(replyId, principal);

    return yield* Effect.if(reply.repliesToId === null, {
      onTrue: () => Effect.succeed(reply),
      onFalse: () =>
        Effect.fail(
          new ReintersectApiReplyNotFoundError({
            ...reintersectApiErrorFields("The reply does not exist or is not accessible.", [
              "path",
              "replyId",
            ]),
            replyId,
          }),
        ),
    });
  },
);
