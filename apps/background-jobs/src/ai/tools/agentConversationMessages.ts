import type { ConversationPageOptions } from "#ai/tools/conversationMessagePages";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Order } from "effect";
import { rawMessageId } from "#ai/tools/conversationAccess";
import { conversationMessagePage } from "#ai/tools/conversationMessagePages";
import { InvalidConversationMessageCursorError } from "#ai/tools/conversationReplies";
import { withSafeToolFailure } from "#ai/tools/lib";

const MESSAGE_INDEX_SELECT = { id: true, createdAt: true } as const;

export const agentMessagePage = Effect.fn("ai.ReadConversation.agentMessagePage")(function* ({
  conversationId,
  position,
  limit = 20,
}: ConversationPageOptions) {
  const db = yield* PrismaService;

  const cursor = "messageId" in position ? rawMessageId(position.messageId) : undefined;
  const anchors =
    cursor === undefined
      ? []
      : yield* withSafeToolFailure(
          Effect.all(
            [
              db.memberAgentConversationUserMessage.findFirst({
                where: { conversationId, id: cursor },
                select: MESSAGE_INDEX_SELECT,
              }),
              db.memberAgentConversationAssistantMessage.findFirst({
                where: { conversationId, id: cursor },
                select: MESSAGE_INDEX_SELECT,
              }),
            ],
            { concurrency: 2 },
          ),
        );
  const anchor = Option.getOrUndefined(Array.head(Array.filterMap(anchors, Option.fromNullable)));

  if (cursor !== undefined && anchor === undefined) {
    const guidance = "Use a message ID from this conversation.";

    return yield* new InvalidConversationMessageCursorError({
      conversationId,
      cursor,
      guidance,
      message: guidance,
    });
  }

  const read = (reverse: boolean) => {
    const comparison = reverse ? "lt" : "gt";
    const direction = reverse ? ("desc" as const) : ("asc" as const);
    const args = {
      where: {
        conversationId,
        ...(anchor === undefined
          ? {}
          : {
              OR: [
                { createdAt: { [comparison]: anchor.createdAt } },
                { createdAt: anchor.createdAt, id: { [comparison]: anchor.id } },
              ],
            }),
      },
      select: MESSAGE_INDEX_SELECT,
      orderBy: [{ createdAt: direction }, { id: direction }],
      take: limit + 1,
    };

    return withSafeToolFailure(
      Effect.all(
        [
          db.memberAgentConversationUserMessage.findMany(args),
          db.memberAgentConversationAssistantMessage.findMany(args),
        ],
        { concurrency: 2 },
      ),
    ).pipe(Effect.map(Array.flatten));
  };
  const windows =
    position.kind === "around"
      ? yield* Effect.all([read(true), read(false)], { concurrency: 2 })
      : [yield* read(position.kind === "latest" || position.kind === "before")];
  const entries = Array.sort(
    [...Array.flatten(windows), ...(anchor === undefined ? [] : [anchor])],
    Order.struct({ createdAt: Order.Date, id: Order.string }),
  );
  const page = yield* conversationMessagePage({
    conversationId,
    position,
    limit,
    ids: entries.map(({ id }) => id),
  });

  return {
    ids: entries.slice(page.start, page.end).map(({ id }) => id),
    previous: page.previous,
    next: page.next,
  };
});
