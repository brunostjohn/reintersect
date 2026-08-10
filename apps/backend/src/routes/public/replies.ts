import type { JSONContent } from "@tiptap/core";
import { HttpApiBuilder } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { ReintersectApi } from "@reintersect/api";
import { CurrentReintersectApiPrincipal } from "@reintersect/api/server";
import { createUlid } from "@reintersect/database/ulid";
import { ServerZero } from "@reintersect/zero/server";
import { Clock, Effect, Option } from "effect";
import { commentServerMutators } from "#mutations/server/comment";
import {
  loadAccessibleConversation,
  loadAccessibleReply,
  loadAccessibleTopLevelReply,
} from "#public/access";
import { prepareReplyDocument } from "#public/documents";
import { toReintersectReply } from "#public/dto";
import { REINTERSECT_API_DEFAULT_PAGE_SIZE } from "#public/pagination";
import {
  loadReplyPage,
  loadReplyParent,
  replyMutationContext,
  replyMutationFailure,
  requireReplyOwnership,
  toReplyPage,
} from "#public/replies";

export const ReintersectRepliesApiLive = HttpApiBuilder.group(
  ReintersectApi,
  "replies",
  (handlers) =>
    handlers
      .handle(
        "list",
        Effect.fn("reintersectApi.replies.list")(function* ({ path, urlParams }) {
          const principal = yield* CurrentReintersectApiPrincipal;

          yield* loadAccessibleConversation(path.conversationId, principal);

          const limit = urlParams.limit ?? REINTERSECT_API_DEFAULT_PAGE_SIZE;
          const rows = yield* loadReplyPage({
            cursor: urlParams.cursor,
            limit,
            parent: { postId: path.conversationId, repliesToId: null },
          });

          return yield* toReplyPage(rows, limit);
        }),
      )
      .handle(
        "listSubreplies",
        Effect.fn("reintersectApi.replies.listSubreplies")(function* ({ path, urlParams }) {
          const principal = yield* CurrentReintersectApiPrincipal;

          yield* loadAccessibleTopLevelReply(path.replyId, principal);

          const limit = urlParams.limit ?? REINTERSECT_API_DEFAULT_PAGE_SIZE;
          const rows = yield* loadReplyPage({
            cursor: urlParams.cursor,
            limit,
            parent: { repliesToId: path.replyId },
          });

          return yield* toReplyPage(rows, limit);
        }),
      )
      .handle(
        "get",
        Effect.fn("reintersectApi.replies.get")(function* ({ path }) {
          const principal = yield* CurrentReintersectApiPrincipal;

          const reply = yield* loadAccessibleReply(path.replyId, principal);

          return yield* toReintersectReply(reply);
        }),
      )
      .handle(
        "create",
        Effect.fn("reintersectApi.replies.create")(function* ({ path, payload }) {
          const principal = yield* CurrentReintersectApiPrincipal;
          const zero = yield* ServerZero;

          yield* loadAccessibleConversation(path.conversationId, principal);
          yield* Option.match(Option.fromNullable(payload.parentReplyId), {
            onNone: () => Effect.void,
            onSome: (parentReplyId) =>
              loadReplyParent({ conversationId: path.conversationId, parentReplyId, principal }),
          });

          const prepared = yield* prepareReplyDocument(payload.content, { principal });
          const id = createId();
          const createdAt = yield* Clock.currentTimeMillis;

          yield* zero
            .runServerMutator(commentServerMutators.create, {
              args: {
                id,
                postId: path.conversationId,
                content: prepared.document as JSONContent,
                repliesToId: payload.parentReplyId,
                createdAt,
                eventId: createUlid(createdAt),
                threadSubscriberId: createId(),
                postSubscriberId: createId(),
              },
              ctx: replyMutationContext(principal),
            })
            .pipe(Effect.mapError((error) => replyMutationFailure(error, prepared.assetIds)));

          const reply = yield* loadAccessibleReply(id, principal);

          return yield* toReintersectReply(reply);
        }),
      )
      .handle(
        "update",
        Effect.fn("reintersectApi.replies.update")(function* ({ path, payload }) {
          const principal = yield* CurrentReintersectApiPrincipal;
          const zero = yield* ServerZero;

          const existing = yield* loadAccessibleReply(path.replyId, principal);

          yield* requireReplyOwnership(existing, principal);

          const prepared = yield* prepareReplyDocument(payload.content, {
            existingReplyId: path.replyId,
            principal,
          });

          yield* zero
            .runServerMutator(commentServerMutators.edit, {
              args: { id: path.replyId, content: prepared.document as JSONContent },
              ctx: replyMutationContext(principal),
            })
            .pipe(Effect.mapError((error) => replyMutationFailure(error, prepared.assetIds)));

          const reply = yield* loadAccessibleReply(path.replyId, principal);

          return yield* toReintersectReply(reply);
        }),
      ),
);
