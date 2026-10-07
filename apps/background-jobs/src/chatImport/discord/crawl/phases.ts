import type {
  DiscordCrawlContext,
  DiscordCrawlCursor,
  PlacedDiscordChannel,
} from "#chatImport/discord/crawl/types";
import { snowflakeToMs } from "@reintersect/discord-export";
import { Discord } from "@reintersect/effect/services";
import { isPrivateThreadKind } from "@reintersect/zero/chatImport/privacy";
import { Array, Chunk, Effect, Option, pipe, Stream } from "effect";
import {
  DISCORD_CRAWL_MESSAGES_PER_RUN,
  DISCORD_CRAWL_THREAD_MESSAGES_PER_RUN,
} from "#chatImport/discord/crawl/constants";
import { DiscordCrawlStep } from "#chatImport/discord/crawl/step";
import {
  type CrawlThread,
  hasThreadPhase,
  listChannelThreads,
  planThreadBatch,
  threadsAfter,
} from "#chatImport/discord/crawl/threadList";
import { fetchThreadMessages } from "#chatImport/discord/crawl/threadMessages";
import { toDiscordMessage } from "#chatImport/discord/crawl/toDiscordMessage";
import { nextCursor, writeDiscordMessages } from "#chatImport/discord/crawl/write";

interface CrawlPhaseOptions {
  readonly context: DiscordCrawlContext;
  readonly channel: PlacedDiscordChannel;
  readonly cursor: DiscordCrawlCursor;
}

export const crawlChannelMessages = Effect.fn("chatImport.discord.crawlChannelMessages")(
  function* ({ context, channel, cursor }: CrawlPhaseOptions) {
    const discord = yield* Discord;

    const threaded = hasThreadPhase(channel.kind);
    const page = yield* discord
      .messages({ channelId: channel.sourceChannelId, before: cursor.before })
      .pipe(
        Stream.takeWhile(({ id }) => channel.fold || snowflakeToMs(id) >= context.window.startMs),
        Stream.take(DISCORD_CRAWL_MESSAGES_PER_RUN),
        Stream.runCollect,
        Effect.map(Chunk.toReadonlyArray),
      );
    const messages = pipe(
      page,
      Array.filter((message) => !threaded || Option.isNone(message.thread)),
      Array.map((message) => toDiscordMessage(message, { cdnBaseUrl: context.cdnBaseUrl })),
    );
    const written = yield* writeDiscordMessages({ context, channel, thread: null, messages });

    yield* Effect.annotateCurrentSpan({
      "chat_import.discord.page_messages": page.length,
      "chat_import.discord.written": written,
    });

    const oldest = Array.last(page).pipe(
      Option.filter(() => page.length >= DISCORD_CRAWL_MESSAGES_PER_RUN),
    );

    if (Option.isSome(oldest)) {
      return DiscordCrawlStep.Next({
        cursor: nextCursor(cursor, { phase: "messages", before: oldest.value.id }),
      });
    }

    if (!threaded) return DiscordCrawlStep.Done();

    return DiscordCrawlStep.Next({ cursor: nextCursor(cursor, { phase: "threads" }) });
  },
);

const ownThread = ({ sourceChannelId, name }: PlacedDiscordChannel): CrawlThread => ({
  id: sourceChannelId,
  name: Option.some(name),
  messageCount: Option.none(),
});

export const crawlChannelThreads = Effect.fn("chatImport.discord.crawlChannelThreads")(function* ({
  context,
  channel,
  cursor,
}: CrawlPhaseOptions) {
  const threads = yield* Effect.if(isPrivateThreadKind(channel.kind), {
    onTrue: () => Effect.succeed<ReadonlyArray<CrawlThread>>([ownThread(channel)]),
    onFalse: () =>
      listChannelThreads({
        guildId: context.guildId,
        channel,
        sinceMs: channel.fold ? Option.none() : Option.some(context.window.startMs),
      }),
  });
  const [batch, rest] = planThreadBatch(
    threadsAfter(threads, Option.fromNullable(cursor.threadCursor)),
    DISCORD_CRAWL_THREAD_MESSAGES_PER_RUN,
  );

  const written = yield* Effect.forEach(batch, (thread) =>
    fetchThreadMessages({ thread, channel, cdnBaseUrl: context.cdnBaseUrl }).pipe(
      Effect.flatMap((fetched) =>
        writeDiscordMessages({
          context,
          channel,
          thread: fetched.thread,
          messages: fetched.messages,
        }),
      ),
    ),
  );

  yield* Effect.annotateCurrentSpan({
    "chat_import.discord.thread_batch": batch.length,
    "chat_import.discord.threads_left": rest.length,
    "chat_import.discord.written": Array.reduce(written, 0, (total, count) => total + count),
  });

  return Option.match(
    Array.last(batch).pipe(Option.filter(() => Array.isNonEmptyReadonlyArray(rest))),
    {
      onNone: () => DiscordCrawlStep.Done(),
      onSome: (last) =>
        DiscordCrawlStep.Next({
          cursor: nextCursor(cursor, { phase: "threads", threadCursor: last.id }),
        }),
    },
  );
});
