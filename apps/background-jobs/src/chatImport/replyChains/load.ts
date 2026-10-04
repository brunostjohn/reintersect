import type { ChainMessageDetail, ChainRow } from "#chatImport/replyChains/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";

const LOOKUP_CHUNK = 2000;

const CHAIN_ROW_SELECT = {
  id: true,
  sourceMessageId: true,
  sourceThreadId: true,
  replyToSourceMessageId: true,
  kind: true,
  createdAt: true,
  promotedAt: true,
  chainThreadId: true,
  replyChainCheckedAt: true,
  author: { select: { isBot: true } },
} as const;

const openReplies = (importId: string) => ({
  importId,
  kind: "message" as const,
  replyToSourceMessageId: { not: null },
  promotedAt: null,
  chainThreadId: null,
});

const foldingChannelIds = Effect.fn("chatImport.replyChains.foldingChannels")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const folding = yield* db.chatImportChannel.findMany({
    where: { importId, decision: "fold", foldSkipReason: null },
    select: { sourceChannelId: true },
  });

  return Array.map(folding, ({ sourceChannelId }) => sourceChannelId);
});

export const hasOpenReplies = Effect.fn("chatImport.replyChains.hasOpenReplies")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const folding = yield* foldingChannelIds(importId);
  const reply = yield* db.chatArchiveMessage.findFirst({
    where: { ...openReplies(importId), sourceChannelId: { notIn: folding } },
    select: { id: true },
  });

  return reply !== null;
});

export const loadChainChannels = Effect.fn("chatImport.replyChains.loadChannels")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const folding = yield* foldingChannelIds(importId);
  const replied = yield* db.chatArchiveMessage.findMany({
    where: { ...openReplies(importId), sourceChannelId: { notIn: folding } },
    distinct: ["sourceChannelId"],
    select: { sourceChannelId: true },
  });

  return yield* db.chatImportChannel.findMany({
    where: {
      importId,
      sourceChannelId: { in: Array.map(replied, ({ sourceChannelId }) => sourceChannelId) },
    },
    orderBy: { sourceChannelId: "asc" },
    select: { sourceChannelId: true, name: true, kind: true, categoryName: true },
  });
});

interface LoadChainRowsOptions {
  readonly importId: string;
  readonly sourceChannelId: string;
}

export const loadChainRows = Effect.fn("chatImport.replyChains.loadRows")(function* ({
  importId,
  sourceChannelId,
}: LoadChainRowsOptions) {
  const db = yield* PrismaService;

  const replies = yield* db.chatArchiveMessage.findMany({
    where: { importId, sourceChannelId, kind: "message", replyToSourceMessageId: { not: null } },
    select: CHAIN_ROW_SELECT,
  });
  const targetIds = pipe(
    replies,
    Array.filterMap(({ replyToSourceMessageId }) => Option.fromNullable(replyToSourceMessageId)),
    HashSet.fromIterable,
    Array.fromIterable,
  );
  const targets = yield* Effect.forEach(Array.chunksOf(targetIds, LOOKUP_CHUNK), (ids) =>
    db.chatArchiveMessage.findMany({
      where: { importId, sourceChannelId, sourceMessageId: { in: ids } },
      select: CHAIN_ROW_SELECT,
    }),
  );

  return pipe(
    [...replies, ...Array.flatten(targets)],
    Array.map(
      ({ author, promotedAt, replyChainCheckedAt, ...row }): ChainRow => ({
        ...row,
        human: author !== null && !author.isBot,
        promoted: promotedAt !== null,
        checked: replyChainCheckedAt !== null,
      }),
    ),
    Array.map((row) => [row.id, row] as const),
    HashMap.fromIterable,
    HashMap.toValues,
  );
});

export const loadChainDetails = Effect.fn("chatImport.replyChains.loadDetails")(function* (
  ids: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const rows = yield* Effect.forEach(Array.chunksOf(ids, LOOKUP_CHUNK), (chunk) =>
    db.chatArchiveMessage.findMany({
      where: { id: { in: chunk } },
      select: {
        id: true,
        plainText: true,
        author: { select: { displayName: true } },
        _count: { select: { files: true } },
      },
    }),
  );

  return HashMap.fromIterable(
    Array.map(
      Array.flatten(rows),
      ({ id, plainText, author, _count }) =>
        [
          id,
          {
            author: author?.displayName ?? "Unknown",
            text: plainText,
            attachments: _count.files,
          } satisfies ChainMessageDetail,
        ] as const,
    ),
  );
});
