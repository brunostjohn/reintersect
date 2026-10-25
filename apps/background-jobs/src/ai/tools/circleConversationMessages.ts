import type { ConversationPageOptions } from "#ai/tools/conversationMessagePages";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { rawMessageId } from "#ai/tools/conversationAccess";
import { InvalidConversationMessageCursorError, REPLY_SELECT } from "#ai/tools/conversationReplies";
import { withSafeToolFailure } from "#ai/tools/lib";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

interface CircleMessagePageOptions extends ConversationPageOptions {
  readonly circleWhere: Prisma.TeamWhereInput;
  readonly replyScope: Prisma.TeamMessageBoardPostCommentWhereInput;
}

interface ReadMessageRowsOptions {
  readonly reverse: boolean;
  readonly take: number;
  readonly skip: number;
}

export const circleMessagePage = Effect.fn("ai.ReadConversation.circleMessagePage")(function* ({
  conversationId,
  position,
  limit = 20,
  circleWhere,
  replyScope,
}: CircleMessagePageOptions) {
  const db = yield* PrismaService;

  const where = {
    ...PUBLISHED_COMMENT,
    postId: conversationId,
    post: { team: circleWhere },
    ...replyScope,
  };
  const cursor = "messageId" in position ? rawMessageId(position.messageId) : undefined;

  if (cursor !== undefined) {
    const anchor = yield* withSafeToolFailure(
      db.teamMessageBoardPostComment.findFirst({
        where: { id: cursor, ...where },
        select: { id: true },
      }),
    ).pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(anchor)) {
      const guidance =
        "The message is not in this conversation or is not accessible. Use a message ID or a position returned by this conversation.";

      return yield* new InvalidConversationMessageCursorError({
        conversationId,
        cursor,
        guidance,
        message: guidance,
      });
    }
  }

  const read = ({ reverse, take, skip }: ReadMessageRowsOptions) =>
    withSafeToolFailure(
      db.teamMessageBoardPostComment.findMany({
        where,
        select: REPLY_SELECT,
        orderBy: [{ createdAt: reverse ? "desc" : "asc" }, { id: reverse ? "desc" : "asc" }],
        take,
        ...(cursor === undefined ? {} : { cursor: { id: cursor }, skip }),
      }),
    );

  if (position.kind === "around") {
    const before = yield* read({ reverse: true, take: limit + 1, skip: 1 });
    const afterLimit = limit - Math.min(before.length, Math.floor(limit / 2));
    const after = yield* read({ reverse: false, take: afterLimit + 1, skip: 0 });
    const later = after.slice(0, afterLimit);
    const earlier = Array.reverse(before.slice(0, limit - later.length));
    const rows = [...earlier, ...later];

    return {
      rows,
      previous:
        before.length > earlier.length ? { kind: "before" as const, messageId: rows[0].id } : null,
      next:
        after.length > afterLimit
          ? { kind: "after" as const, messageId: rows[rows.length - 1].id }
          : null,
    };
  }

  const readBackwards = position.kind === "latest" || position.kind === "before";
  const found = yield* read({ reverse: readBackwards, take: limit + 1, skip: 1 });
  const selected = found.slice(0, limit);
  const rows = readBackwards ? Array.reverse(selected) : selected;
  const hasEarlier = readBackwards ? found.length > limit : position.kind === "after";
  const hasLater = readBackwards ? position.kind === "before" : found.length > limit;
  const previous = hasEarlier
    ? Option.match(Array.head(rows), {
        onNone: () => ({ kind: "latest" as const }),
        onSome: ({ id }) => ({ kind: "before" as const, messageId: id }),
      })
    : null;
  const next = hasLater
    ? Option.match(Array.last(rows), {
        onNone: () => ({ kind: "start" as const }),
        onSome: ({ id }) => ({ kind: "after" as const, messageId: id }),
      })
    : null;

  return { rows, previous, next };
});
