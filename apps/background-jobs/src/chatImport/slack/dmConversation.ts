import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";

export interface RecordDmConversationOptions {
  readonly importId: string;
  readonly memberIds: readonly [string, string];
  readonly newestMessageId: string;
  readonly count: number;
  readonly opened: boolean;
}

export const recordDmConversation = Effect.fn("chatImport.recordDmConversation")(function* ({
  importId,
  memberIds,
  newestMessageId,
  count,
  opened,
}: RecordDmConversationOptions) {
  const db = yield* PrismaService;

  const [leftMemberId, rightMemberId] = memberIds;
  const directions = [
    [leftMemberId, rightMemberId],
    [rightMemberId, leftMemberId],
  ] as const;
  const conversations = opened ? 1 : 0;

  yield* db.memberChatConversation.updateMany({
    where: {
      OR: Array.map(directions, ([fromMemberId, toMemberId]) => ({ fromMemberId, toMemberId })),
      lastReadMessage: { chatImportDirectMessage: { isNot: null } },
    },
    data: { lastReadMessageId: newestMessageId },
  });
  yield* Effect.forEach(
    directions,
    ([fromMemberId, toMemberId]) =>
      db.memberChatConversation.upsert({
        where: { fromMemberId_toMemberId: { fromMemberId, toMemberId } },
        create: {
          fromMemberId,
          toMemberId,
          lastReadMessageId: newestMessageId,
          unreadCount: 0,
          messageCount: count,
          eventCount: count,
        },
        update: {
          messageCount: { increment: count },
          eventCount: { increment: count },
        },
      }),
    { discard: true },
  );
  yield* db.chatImport.update({
    where: { id: importId },
    data: {
      dmMessagesImported: { increment: count },
      dmConversationsImported: { increment: conversations },
    },
  });

  return conversations;
});
