import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { DiscordMessage } from "#types";
import type {
  DceArchiveChannel,
  DceArchiveThread,
  DceChannelMessages,
  DceThreadMessages,
} from "./types.ts";
import { Array, Effect, HashMap, HashSet, Option, Order, pipe } from "effect";
import { classifyDiscordMessage } from "#message";
import { SNOWFLAKE_ORDER } from "#snowflake";
import { decodeDceExport } from "./decode.ts";
import { dceToDiscordMessages } from "./messages.ts";

const MESSAGE_ORDER = Order.mapInput(SNOWFLAKE_ORDER, (message: DiscordMessage) => message.id);

const sortedUnique = (messages: ReadonlyArray<DiscordMessage>) =>
  Array.dedupeAdjacentWith(
    Array.sort(messages, MESSAGE_ORDER),
    (left, right) => left.id === right.id,
  );

interface ReadFilesOptions {
  readonly archive: ZipArchive;
  readonly entryNames: ReadonlyArray<string>;
  readonly maxEntryBytes: number;
}

const readMessages = ({ archive, entryNames, maxEntryBytes }: ReadFilesOptions) =>
  Effect.map(
    Effect.forEach(entryNames, (entryName) =>
      Effect.flatMap(archive.readEntry(entryName, { maxBytes: maxEntryBytes }), (bytes) =>
        decodeDceExport({ entryName, bytes }),
      ),
    ),
    (files) => ({
      messages: sortedUnique(Array.flatMap(files, dceToDiscordMessages)),
      invalidCount: Array.reduce(files, 0, (total, file) => total + file.invalidCount),
    }),
  );

const starterMessageId = (thread: DceArchiveThread, messages: ReadonlyArray<DiscordMessage>) =>
  pipe(
    Array.findFirst(messages, (message) => message.id === thread.id),
    Option.orElse(() =>
      Array.findFirst(messages, (message) => classifyDiscordMessage(message) === "keep"),
    ),
    Option.orElse(() => Array.head(messages)),
    Option.map((message) => message.id),
    Option.getOrNull,
  );

interface ThreadMessagesOptions {
  readonly thread: DceArchiveThread;
  readonly messages: ReadonlyArray<DiscordMessage>;
  readonly parentById: HashMap.HashMap<string, DiscordMessage>;
}

const threadMessages = ({ thread, messages, parentById }: ThreadMessagesOptions) => {
  const hasStarter = Array.some(messages, (message) => message.id === thread.id);
  const starter = hasStarter ? Option.none() : HashMap.get(parentById, thread.id);
  const merged = sortedUnique([...Option.toArray(starter), ...messages]);

  return {
    thread: {
      id: thread.id,
      name: thread.name,
      starterMessageId: starterMessageId(thread, merged),
    },
    messages: merged,
  } satisfies DceThreadMessages;
};

interface ReadDceChannelOptions {
  readonly archive: ZipArchive;
  readonly channel: DceArchiveChannel;
  readonly maxEntryBytes: number;
}

export const readDceChannel = Effect.fn("discordExport.readDceChannel")(function* ({
  archive,
  channel,
  maxEntryBytes,
}: ReadDceChannelOptions) {
  const own = yield* readMessages({ archive, entryNames: channel.entryNames, maxEntryBytes });
  const threads = yield* Effect.forEach(channel.threads, (thread) =>
    Effect.map(readMessages({ archive, entryNames: thread.entryNames, maxEntryBytes }), (read) => ({
      thread,
      ...read,
    })),
  );

  const threadIds = HashSet.fromIterable(Array.map(channel.threads, (thread) => thread.id));
  const parentById = HashMap.fromIterable(
    Array.map(own.messages, (message) => [message.id, message] as const),
  );

  yield* Effect.annotateCurrentSpan("discordExport.threads", channel.threads.length);

  return {
    messages: Array.filter(own.messages, (message) => !HashSet.has(threadIds, message.id)),
    threads: Array.map(threads, ({ thread, messages }) =>
      threadMessages({ thread, messages, parentById }),
    ),
    invalidCount: Array.reduce(
      threads,
      own.invalidCount,
      (total, read) => total + read.invalidCount,
    ),
  } satisfies DceChannelMessages;
});
