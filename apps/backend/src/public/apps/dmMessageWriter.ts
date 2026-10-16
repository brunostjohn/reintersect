import type { AppendAppDmMessageOptions } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { DmAppSystemDataSchema } from "@reintersect/zero/mutations";
import { Clock, Effect } from "effect";
import { claimPendingBlock } from "./replyRows";

interface CountDmMessageOptions {
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly createdAt: Date;
  readonly unread: boolean;
}

const countDmMessage = Effect.fn("appDmMessages.count")(function* ({
  fromMemberId,
  toMemberId,
  createdAt,
  unread,
}: CountDmMessageOptions) {
  const db = yield* PrismaService;

  const unreadStep = unread ? 1 : 0;

  yield* db.memberChatConversation.upsert({
    where: { fromMemberId_toMemberId: { fromMemberId, toMemberId } },
    create: {
      fromMemberId,
      toMemberId,
      unreadCount: unreadStep,
      messageCount: 1,
      eventCount: 1,
      createdAt,
      updatedAt: createdAt,
    },
    update: {
      unreadCount: { increment: unreadStep },
      messageCount: { increment: 1 },
      eventCount: { increment: 1 },
    },
  });
});

export const appendAppDmMessage = Effect.fn("appDmMessages.append")(function* ({
  target,
  install,
  invocationId,
  content,
  claimBlockId,
}: AppendAppDmMessageOptions) {
  const db = yield* PrismaService;

  const { fromMemberId, toMemberId, replyToMessageId } = target;
  const messageId = yield* Effect.sync(createId);
  const nowMs = yield* Clock.currentTimeMillis;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const latest = yield* db.memberChatMessage.findFirst({
        where: {
          OR: [
            { fromMemberId, toMemberId },
            { fromMemberId: toMemberId, toMemberId: fromMemberId },
          ],
        },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      });
      const createdAt = new Date(Math.max(nowMs, (latest?.createdAt.getTime() ?? 0) + 1));

      yield* db.memberChatMessage.create({
        data: {
          id: messageId,
          content,
          kind: "system",
          systemData: DmAppSystemDataSchema.make({
            type: "app",
            appId: install.appId,
            installId: install.installId,
            invocationId,
          }),
          fromMemberId,
          toMemberId,
          replyToMessageId,
          createdAt,
          updatedAt: createdAt,
        },
      });
      yield* countDmMessage({ fromMemberId, toMemberId, createdAt, unread: true });
      yield* countDmMessage({
        fromMemberId: toMemberId,
        toMemberId: fromMemberId,
        createdAt,
        unread: false,
      });
      yield* Effect.transposeMapOption(claimBlockId, (blockId) =>
        claimPendingBlock({ blockId, host: { messageId } }),
      );

      return { messageId, createdAt };
    }),
  );
});
