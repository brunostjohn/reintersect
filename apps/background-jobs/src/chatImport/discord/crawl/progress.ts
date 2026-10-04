import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect } from "effect";

export const placedChannelsWhere = (importId: string) =>
  ({
    importId,
    decision: { not: "skip" },
    group: { is: { confirmed: true, teamId: { not: null } } },
  }) satisfies Prisma.ChatImportChannelWhereInput;

export const uncrawledChannelCount = Effect.fn("chatImport.discord.uncrawledChannelCount")(
  function* (importId: string) {
    const db = yield* PrismaService;

    return yield* db.chatImportChannel.count({
      where: { ...placedChannelsWhere(importId), historyCrawledAt: null },
    });
  },
);

interface MarkChannelCrawledOptions {
  readonly importId: string;
  readonly channelId: string;
  readonly failed: boolean;
}

export const markChannelCrawled = Effect.fn("chatImport.discord.markChannelCrawled")(function* ({
  importId,
  channelId,
  failed,
}: MarkChannelCrawledOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const crawled = yield* db.chatImportChannel.updateMany({
    where: { importId, sourceChannelId: channelId, historyCrawledAt: null },
    data: { historyCrawledAt: new Date(now) },
  });

  if (crawled.count === 0) return false;

  yield* db.chatImport.updateMany({
    where: { id: importId, status: "active" },
    data: {
      historyChannelsDone: { increment: 1 },
      historyChannelsFailed: { increment: failed ? 1 : 0 },
    },
  });

  return true;
});
