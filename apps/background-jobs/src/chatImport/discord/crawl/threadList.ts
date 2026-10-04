import type { DiscordThread, DiscordThreadVisibility } from "@reintersect/effect/services";
import type { DiscordChannelKind, PlacedDiscordChannel } from "#chatImport/discord/crawl/types";
import { SNOWFLAKE_ORDER, snowflakeToMs } from "@reintersect/discord-export";
import { Discord } from "@reintersect/effect/services";
import { Array, Chunk, Effect, Option, Order, pipe, Stream } from "effect";

const THREAD_ORDER = Order.mapInput(SNOWFLAKE_ORDER, (thread: DiscordThread) => thread.id);

const THREADED_KINDS: ReadonlyArray<DiscordChannelKind> = [
  "text",
  "announcement",
  "forum",
  "media",
];

const THREADS_ONLY_KINDS: ReadonlyArray<DiscordChannelKind> = ["forum", "media"];

export const hasThreadPhase = (kind: DiscordChannelKind) => Array.contains(THREADED_KINDS, kind);

export const hasMessagesPhase = (kind: DiscordChannelKind) =>
  !Array.contains(THREADS_ONLY_KINDS, kind);

const archivedVisibilities = (kind: DiscordChannelKind): ReadonlyArray<DiscordThreadVisibility> =>
  kind === "text" ? ["public", "private"] : ["public"];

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
  readonly visibility: DiscordThreadVisibility;
  readonly sinceMs: Option.Option<number>;
}

const archivedThreads = Effect.fn("chatImport.discord.archivedThreads")(function* ({
  channel,
  visibility,
  sinceMs,
}: ArchivedThreadsOptions) {
  const discord = yield* Discord;

  const threads = discord.archivedThreads({ channelId: channel.sourceChannelId, visibility }).pipe(
    Stream.takeWhile((thread) =>
      Option.match(sinceMs, {
        onNone: () => true,
        onSome: (since) => archivedAtMs(thread) >= since,
      }),
    ),
    Stream.runCollect,
    Effect.map(Chunk.toReadonlyArray),
  );

  if (visibility === "public") return yield* threads;

  return yield* threads.pipe(
    Effect.catchTag("DiscordRequestError", (error) =>
      Effect.if(error.reason === "forbidden", {
        onTrue: () => Effect.succeed<ReadonlyArray<DiscordThread>>([]),
        onFalse: () => Effect.fail(error),
      }),
    ),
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
  const archived = yield* Effect.forEach(archivedVisibilities(channel.kind), (visibility) =>
    archivedThreads({ channel, visibility, sinceMs }),
  );
  const threads = pipe(
    active,
    Array.filter(({ parentId }) => Option.contains(parentId, channel.sourceChannelId)),
    Array.appendAll(Array.flatten(archived)),
    Array.filter(isActiveSince(sinceMs)),
    Array.sort(THREAD_ORDER),
    Array.dedupeAdjacentWith((left, right) => left.id === right.id),
  );

  yield* Effect.annotateCurrentSpan({ "chat_import.discord.threads": threads.length });

  return threads;
});

export const threadsAfter = (
  threads: ReadonlyArray<DiscordThread>,
  threadCursor: Option.Option<string>,
) =>
  Option.match(threadCursor, {
    onNone: () => threads,
    onSome: (cursor) =>
      Array.filter(threads, ({ id }) => Order.greaterThan(SNOWFLAKE_ORDER)(id, cursor)),
  });

export const planThreadBatch = (threads: ReadonlyArray<DiscordThread>, budget: number) => {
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
