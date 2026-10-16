import type { ReintersectApiPrincipal } from "@reintersect/api";
import type { ReplyRow } from "#public/types";
import {
  ReintersectApiInvalidAssetReferenceError,
  ReintersectApiReplyNestingLimitError,
  ReintersectApiReplyNotFoundError,
  ReintersectApiReplyNotOwnedError,
} from "@reintersect/api/errors";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { loadAccessibleReply, requireCursor } from "#public/access";
import { toReintersectReply } from "#public/dto";
import { internalError, invalidDocument, reintersectApiErrorFields } from "#public/errors";
import { nextPageCursor, pageRows, prismaCursor } from "#public/pagination";

export const replyMutationContext = ({
  memberId,
  userId,
  workspaceId,
}: ReintersectApiPrincipal) => ({ memberId, userId, orgId: workspaceId });

const isAssetAssociationFailure = (error: unknown) => {
  if (typeof error !== "object" || error === null || !("_tag" in error)) return false;

  return error._tag === "BadRequestError" || error._tag === "NotAllowedError";
};

const isRejectedContent = (error: unknown): error is InvalidArgumentException =>
  Schema.is(InvalidArgumentException)(error) && error.argumentName === "content";

export const replyMutationFailure = (error: unknown, assetIds: ReadonlyArray<string>) => {
  const assetId = pipe(assetIds[0], Option.fromNullable);

  if (isAssetAssociationFailure(error) && Option.isSome(assetId)) {
    return new ReintersectApiInvalidAssetReferenceError({
      ...reintersectApiErrorFields("An asset reference is unavailable.", ["content"]),
      assetId: assetId.value,
      reason: "conflict",
    });
  }

  return isRejectedContent(error)
    ? invalidDocument({ path: ["content"], reason: "invalid-structure", message: error.message })
    : internalError("The reply could not be saved.");
};

export const requireReplyOwnership = Effect.fn("reintersectApi.replies.requireOwnership")(
  function* (reply: Pick<ReplyRow, "authorId" | "id">, principal: ReintersectApiPrincipal) {
    yield* Effect.if(reply.authorId === principal.memberId, {
      onTrue: () => Effect.void,
      onFalse: () =>
        Effect.fail(
          new ReintersectApiReplyNotOwnedError({
            ...reintersectApiErrorFields("Only the reply author can edit this reply.", [
              "path",
              "replyId",
            ]),
            replyId: reply.id,
          }),
        ),
    });
  },
);

interface LoadReplyParentOptions {
  readonly conversationId: string;
  readonly parentReplyId: string;
  readonly principal: ReintersectApiPrincipal;
}

export const loadReplyParent = Effect.fn("reintersectApi.replies.loadParent")(function* ({
  conversationId,
  parentReplyId,
  principal,
}: LoadReplyParentOptions) {
  const parent = yield* loadAccessibleReply(parentReplyId, principal);

  yield* Effect.if(parent.postId === conversationId, {
    onTrue: () => Effect.void,
    onFalse: () =>
      Effect.fail(
        new ReintersectApiReplyNotFoundError({
          ...reintersectApiErrorFields("The parent reply does not exist or is not accessible.", [
            "parentReplyId",
          ]),
          replyId: parentReplyId,
        }),
      ),
  });

  return yield* Effect.if(parent.repliesToId === null, {
    onTrue: () => Effect.succeed(parent),
    onFalse: () =>
      Effect.fail(
        new ReintersectApiReplyNestingLimitError({
          ...reintersectApiErrorFields("Replies may only be nested one level deep.", [
            "parentReplyId",
          ]),
          parentReplyId,
        }),
      ),
  });
});

export const toReplyPage = Effect.fn("reintersectApi.replies.page")(function* (
  rows: ReadonlyArray<ReplyRow>,
  limit: number,
) {
  const items = yield* Effect.forEach(pageRows(rows, limit), toReintersectReply, {
    concurrency: 8,
  });

  return { items, nextCursor: nextPageCursor(rows, limit) };
});

interface LoadReplyPageOptions {
  readonly cursor?: string;
  readonly limit: number;
  readonly parent: { readonly postId?: string; readonly repliesToId: string | null };
}

export const loadReplyPage = Effect.fn("reintersectApi.replies.loadPage")(function* ({
  cursor,
  limit,
  parent,
}: LoadReplyPageOptions) {
  const db = yield* PrismaService;

  yield* pipe(
    Option.fromNullable(cursor),
    Option.map((id) =>
      requireCursor(
        id,
        db.teamMessageBoardPostComment
          .findFirst({
            where: { id, ...parent },
            select: { id: true },
          })
          .pipe(
            Effect.catchTag("PrismaConnectionError", () =>
              Effect.fail(internalError("The reply cursor could not be validated.")),
            ),
          ),
      ),
    ),
    Effect.transposeOption,
    Effect.asVoid,
  );

  return yield* db.teamMessageBoardPostComment
    .findMany({
      where: { ...parent, postId: parent.postId ?? { not: null } },
      include: { author: { select: ACTOR_IDENTITY_SELECT } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: limit + 1,
      ...prismaCursor(cursor),
    })
    .pipe(
      Effect.map(
        Array.filterMap((row) =>
          Option.map(Option.fromNullable(row.postId), (postId) => ({ ...row, postId })),
        ),
      ),
      Effect.catchTag("PrismaConnectionError", () =>
        Effect.fail(internalError("The replies could not be loaded.")),
      ),
    );
});
