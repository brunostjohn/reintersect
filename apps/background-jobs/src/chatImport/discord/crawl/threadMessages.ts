import type { DiscordDraftThread, DiscordMessage } from "@reintersect/discord-export";
import type { DiscordRequestError } from "@reintersect/effect/errors";
import type { DiscordMessage as DiscordApiMessage } from "@reintersect/effect/services";
import type { CrawlThread } from "#chatImport/discord/crawl/threadList";
import type { DiscordChannelKind, PlacedDiscordChannel } from "#chatImport/discord/crawl/types";
import {
  classifyDiscordMessage,
  DISCORD_MESSAGE_TYPES,
  SNOWFLAKE_ORDER,
} from "@reintersect/discord-export";
import { Discord } from "@reintersect/effect/services";
import { Array, Chunk, Effect, Option, Order, pipe, Stream } from "effect";
import { toDiscordMessage } from "#chatImport/discord/crawl/toDiscordMessage";

const MESSAGE_ORDER = Order.mapInput(SNOWFLAKE_ORDER, (message: DiscordMessage) => message.id);

const PARENT_STARTER_KINDS: ReadonlyArray<DiscordChannelKind> = ["text", "announcement"];

export const startsInParent = (kind: DiscordChannelKind) =>
  Array.contains(PARENT_STARTER_KINDS, kind);

export const isMissingAccess = (error: DiscordRequestError) =>
  error.reason === "forbidden" || error.reason === "notFound";

const orWhenMissing =
  <A>(fallback: A) =>
  (error: DiscordRequestError) =>
    Effect.if(isMissingAccess(error), {
      onTrue: () => Effect.succeed(fallback),
      onFalse: () => Effect.fail(error),
    });

const needsParentStarter = (
  thread: CrawlThread,
  channel: PlacedDiscordChannel,
  messages: ReadonlyArray<DiscordApiMessage>,
) =>
  startsInParent(channel.kind) &&
  !Array.some(messages, ({ id }) => id === thread.id) &&
  (messages.length === 0 ||
    Array.some(messages, ({ type }) => type === DISCORD_MESSAGE_TYPES.threadStarter));

const starterMessageId = (thread: CrawlThread, messages: ReadonlyArray<DiscordMessage>) =>
  pipe(
    Array.findFirst(messages, ({ id }) => id === thread.id),
    Option.orElse(() =>
      Array.findFirst(messages, (message) => classifyDiscordMessage(message) === "keep"),
    ),
    Option.orElse(() => Array.head(messages)),
    Option.map(({ id }) => id),
    Option.getOrNull,
  );

interface FetchThreadMessagesOptions {
  readonly thread: CrawlThread;
  readonly channel: PlacedDiscordChannel;
  readonly cdnBaseUrl: string;
}

export const fetchThreadMessages = Effect.fn("chatImport.discord.fetchThreadMessages")(function* ({
  thread,
  channel,
  cdnBaseUrl,
}: FetchThreadMessagesOptions) {
  const discord = yield* Discord;

  const replies = yield* discord
    .messages({ channelId: thread.id })
    .pipe(
      Stream.runCollect,
      Effect.map(Chunk.toReadonlyArray),
      Effect.catchTag("DiscordRequestError", orWhenMissing<ReadonlyArray<DiscordApiMessage>>([])),
    );
  const starter = yield* Effect.if(needsParentStarter(thread, channel, replies), {
    onTrue: () =>
      discord
        .message({ channelId: channel.sourceChannelId, messageId: thread.id })
        .pipe(
          Effect.map(Option.some),
          Effect.catchTag("DiscordRequestError", orWhenMissing(Option.none<DiscordApiMessage>())),
        ),
    onFalse: () => Effect.succeed(Option.none<DiscordApiMessage>()),
  });
  const messages = pipe(
    [...Option.toArray(starter), ...replies],
    Array.map((message) => toDiscordMessage(message, { cdnBaseUrl })),
    Array.sort(MESSAGE_ORDER),
    Array.dedupeAdjacentWith((left, right) => left.id === right.id),
  );
  const draftThread: DiscordDraftThread = {
    id: thread.id,
    name: Option.getOrElse(thread.name, () => ""),
    starterMessageId: starterMessageId(thread, messages),
  };

  return { thread: draftThread, messages, fetched: replies.length };
});
