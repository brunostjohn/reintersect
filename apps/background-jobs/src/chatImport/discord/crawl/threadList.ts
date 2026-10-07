import type { DiscordThread } from "@reintersect/effect/services";
import type { DiscordChannelKind, PlacedDiscordChannel } from "#chatImport/discord/crawl/types";
import { SNOWFLAKE_ORDER, snowflakeToMs } from "@reintersect/discord-export";
import { Discord } from "@reintersect/effect/services";
import { Array, Chunk, Effect, Option, Order, pipe, Stream } from "effect";
import { isPrivateThread } from "#chatImport/discord/snapshot/privateThreads";

const THREAD_ORDER = Order.mapInput(SNOWFLAKE_ORDER, (thread: DiscordThread) => thread.id);

const THREADED_KINDS: ReadonlyArray<DiscordChannelKind> = [
  "text",
  "announcement",
  "forum",
  "media",
  "privateThread",
];

const THREADS_ONLY_KINDS: ReadonlyArray<DiscordChannelKind> = ["forum", "media", "privateThread"];

export const hasThreadPhase = (kind: DiscordChannelKind) => Array.contains(THREADED_KINDS, kind);

export const hasMessagesPhase = (kind: DiscordChannelKind) =>
  !Array.contains(THREADS_ONLY_KINDS, kind);

const lastActivityMs = (thread: DiscordThread) =>
  Math.max(
    snowflakeToMs(thread.id),
    Option.getOrElse(Option.map(thread.lastMessageId, snowflakeToMs), () => 0),
  );

const archivedAtMs = (thread: DiscordThread) =>
  pipe(
    thread.threadMetadata,
    Option.flatMap(({ archiveTimestamp }) => archiveTimestamp),
    Option.map(Date.parse),
    Option.filter(Number.isFinite),
    Option.getOrElse(() => lastActivityMs(thread)),
  );

const isActiveSince = (sinceMs: Option.Option<number>) => (thread: DiscordThread) =>
  Option.match(sinceMs, {
    onNone: () => true,
    onSome: (since) => lastActivityMs(thread) >= since,
  });

interface ArchivedThreadsOptions {
  readonly channel: PlacedDiscordChannel;
  readonly sinceMs: Option.Option<number>;
}

const archivedThreads = Effect.fn("chatImport.discord.archivedThreads")(function* ({
  channel,
  sinceMs,
}: ArchivedThreadsOptions) {
  const discord = yield* Discord;

  return yield* discord
    .archivedThreads({ channelId: channel.sourceChannelId, visibility: "public" })
    .pipe(
      Stream.takeWhile((thread) =>
        Option.match(sinceMs, {
          onNone: () => true,
          onSome: (since) => archivedAtMs(thread) >= since,
        }),
      ),
      Stream.runCollect,
      Effect.map(Chunk.toReadonlyArray),
    );
});

interface ListChannelThreadsOptions {
  readonly guildId: string;
  readonly channel: PlacedDiscordChannel;
  readonly sinceMs: Option.Option<number>;
}

export const listChannelThreads = Effect.fn("chatImport.discord.listChannelThreads")(function* ({
  guildId,
  channel,
  sinceMs,
}: ListChannelThreadsOptions) {
  const discord = yield* Discord;

  const active = yield* discord.activeThreads(guildId);
  const archived = yield* archivedThreads({ channel, sinceMs });
  const threads = pipe(
    active,
    Array.filter(({ parentId }) => Option.contains(parentId, channel.sourceChannelId)),
    Array.appendAll(archived),
    Array.filter((thread) => !isPrivateThread(thread) && isActiveSince(sinceMs)(thread)),
    Array.sort(THREAD_ORDER),
    Array.dedupeAdjacentWith((left, right) => left.id === right.id),
  );

  yield* Effect.annotateCurrentSpan({ "chat_import.discord.threads": threads.length });

  return threads;
});

export type CrawlThread = Pick<DiscordThread, "id" | "name" | "messageCount">;

export const threadsAfter = <Thread extends CrawlThread>(
  threads: ReadonlyArray<Thread>,
  threadCursor: Option.Option<string>,
) =>
  Option.match(threadCursor, {
    onNone: () => threads,
    onSome: (cursor) =>
      Array.filter(threads, ({ id }) => Order.greaterThan(SNOWFLAKE_ORDER)(id, cursor)),
  });

export const planThreadBatch = <Thread extends CrawlThread>(
  threads: ReadonlyArray<Thread>,
  budget: number,
) => {
  const totals = Array.drop(
    Array.scan(
      threads,
      0,
      (total, thread) => total + Option.getOrElse(thread.messageCount, () => 0) + 1,
    ),
    1,
  );
  const fits = Option.match(
    Array.findFirstIndex(totals, (total) => total > budget),
    {
      onNone: () => threads.length,
      onSome: (index) => Math.max(1, index),
    },
  );

  return Array.splitAt(threads, fits);
};
