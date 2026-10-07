import type { DiscordGuild, DiscordMessage, DiscordThread } from "@reintersect/effect/services";
import type { DiscordGuildRead, ImportedChannel } from "#chatImport/discord/snapshot/types";
import { Discord } from "@reintersect/effect/services";
import { Array, Chunk, Effect, HashMap, HashSet, Option, pipe, Stream } from "effect";
import { isMissingAccess } from "#chatImport/discord/crawl/threadMessages";
import { isThreadActive, needsSample } from "#chatImport/discord/snapshot/activity";
import { importedChannels, THREAD_PARENT_KINDS } from "#chatImport/discord/snapshot/channels";
import {
  DISCORD_MEMBER_LIST_MAX,
  DISCORD_SNAPSHOT_CONCURRENCY,
} from "#chatImport/discord/snapshot/constants";
import { isPrivateThread } from "#chatImport/discord/snapshot/privateThreads";

const archivedSinceWindow = (thread: DiscordThread, windowStartMs: number) =>
  pipe(
    thread.threadMetadata,
    Option.flatMap(({ archiveTimestamp }) => archiveTimestamp),
    Option.map(Date.parse),
    Option.match({ onNone: () => true, onSome: (archivedAtMs) => archivedAtMs >= windowStartMs }),
  );

const archivedThreads = Effect.fn("chatImport.discord.snapshot.archivedThreads")(function* (
  { channel, kind }: ImportedChannel,
  windowStartMs: number,
) {
  const discord = yield* Discord;

  const pages = yield* Effect.forEach(
    kind === "text" ? (["public", "private"] as const) : (["public"] as const),
    (visibility) =>
      discord.archivedThreads({ channelId: channel.id, visibility }).pipe(
        Stream.takeWhile((thread) => archivedSinceWindow(thread, windowStartMs)),
        Stream.runCollect,
      ),
  );

  return Array.flatMap(pages, (page) => Chunk.toReadonlyArray(page));
});

const sampleChannel = Effect.fn("chatImport.discord.snapshot.sampleChannel")(function* (
  channelId: string,
) {
  const discord = yield* Discord;

  const page = yield* discord.messages({ channelId }).pipe(Stream.chunks, Stream.runHead);

  return [channelId, Chunk.toReadonlyArray(Option.getOrElse(page, () => Chunk.empty()))] as const;
});

const samplePrivateThread = (threadId: string) =>
  sampleChannel(threadId).pipe(
    Effect.catchTag("DiscordRequestError", (error) =>
      Effect.if(isMissingAccess(error), {
        onTrue: () => Effect.succeed([threadId, Array.empty<DiscordMessage>()] as const),
        onFalse: () => Effect.fail(error),
      }),
    ),
  );

const listMembers = Effect.fn("chatImport.discord.snapshot.members")(function* (
  guild: DiscordGuild,
) {
  const discord = yield* Discord;

  const listable = Option.exists(
    guild.approximateMemberCount,
    (count) => count <= DISCORD_MEMBER_LIST_MAX,
  );

  if (!listable) return Option.none();

  return yield* discord.members(guild.id).pipe(
    Stream.runCollect,
    Effect.map((members) => Option.some(Chunk.toReadonlyArray(members))),
    Effect.catchIf(
      (error) => error._tag === "DiscordRequestError" && error.reason === "forbidden",
      () =>
        Effect.logWarning("Discord member list is not readable", { guildId: guild.id }).pipe(
          Effect.as(Option.none()),
        ),
    ),
  );
});

interface ReadGuildOptions {
  readonly guildId: string;
  readonly windowStartMs: number;
}

export const readGuild = Effect.fn("chatImport.discord.snapshot.read")(function* ({
  guildId,
  windowStartMs,
}: ReadGuildOptions) {
  const discord = yield* Discord;

  const [guild, channels, active] = yield* Effect.all(
    [discord.guild(guildId), discord.guildChannels(guildId), discord.activeThreads(guildId)],
    { concurrency: "unbounded" },
  );
  const imported = importedChannels(channels);
  const [archived, members, samples] = yield* Effect.all(
    [
      Effect.forEach(
        Array.filter(imported, ({ kind }) => HashSet.has(THREAD_PARENT_KINDS, kind)),
        (channel) => archivedThreads(channel, windowStartMs),
        { concurrency: DISCORD_SNAPSHOT_CONCURRENCY },
      ),
      listMembers(guild),
      Effect.forEach(
        Array.filter(imported, (channel) => needsSample(channel, windowStartMs)),
        ({ channel }) => sampleChannel(channel.id),
        { concurrency: DISCORD_SNAPSHOT_CONCURRENCY },
      ),
    ],
    { concurrency: "unbounded" },
  );
  const parentIds = HashSet.fromIterable(Array.map(imported, ({ channel }) => channel.id));
  const threads = pipe(
    Array.appendAll(active, Array.flatten(archived)),
    Array.filter(
      (thread) =>
        Option.exists(thread.parentId, (parentId) => HashSet.has(parentIds, parentId)) &&
        isThreadActive(thread, windowStartMs),
    ),
    Array.map((thread) => [thread.id, thread] as const),
    HashMap.fromIterable,
    HashMap.values,
    Array.fromIterable,
  );
  const threadSamples = yield* Effect.forEach(
    Array.filter(threads, isPrivateThread),
    ({ id }) => samplePrivateThread(id),
    { concurrency: DISCORD_SNAPSHOT_CONCURRENCY },
  );

  yield* Effect.annotateCurrentSpan({
    "chat_import.discord.channel_count": imported.length,
    "chat_import.discord.thread_count": threads.length,
    "chat_import.discord.sampled_channels": samples.length,
    "chat_import.discord.private_threads": threadSamples.length,
    "chat_import.discord.members_listed": Option.isSome(members),
  });

  return {
    guild,
    channels,
    threads,
    members,
    samples: HashMap.fromIterable([...samples, ...threadSamples]),
    windowStartMs,
  } satisfies DiscordGuildRead;
});
