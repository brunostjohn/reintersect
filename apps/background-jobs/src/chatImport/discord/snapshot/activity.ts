import type { ChatImportChannelKind } from "@reintersect/chat-import";
import type { DiscordChannel, DiscordMessage, DiscordThread } from "@reintersect/effect/services";
import type { ActivitySample, ChannelActivityEvidence } from "#chatImport/activityEvidence";
import type { ImportedChannel } from "#chatImport/discord/snapshot/types";
import { snowflakeToMs } from "@reintersect/discord-export";
import { Array, HashSet, Number, Option, Order } from "effect";
import { EMPTY_ACTIVITY_SUMMARY, summarizeActivity } from "#chatImport/activityEvidence";
import { POST_KINDS } from "#chatImport/discord/snapshot/channels";
import { DISCORD_MESSAGES_PAGE_SIZE } from "#chatImport/discord/snapshot/constants";
import { authorName, sampleClass } from "#chatImport/discord/snapshot/messages";

const SAMPLED_KINDS = HashSet.fromIterable<ChatImportChannelKind>([
  "text",
  "announcement",
  "voice",
  "stage",
]);

const toActivitySample = (message: DiscordMessage) =>
  Option.map(
    Option.liftPredicate(sampleClass(message), (kind) => kind !== "noise"),
    (kind) =>
      ({
        sourceChannelId: message.channelId,
        atMs: snowflakeToMs(message.id),
        isBot: kind === "bot",
        authorId: Option.some(message.author.id),
        botName: Option.liftPredicate(authorName(message.author), () => kind === "bot"),
      }) satisfies ActivitySample,
  );

const lastMessageMs = (lastMessageId: Option.Option<string>) =>
  Option.map(lastMessageId, snowflakeToMs);

const threadNewestMs = (thread: DiscordThread) =>
  Math.max(
    snowflakeToMs(thread.id),
    Option.getOrElse(lastMessageMs(thread.lastMessageId), () => 0),
  );

export const isThreadActive = (thread: DiscordThread, windowStartMs: number) =>
  threadNewestMs(thread) >= windowStartMs;

export const needsSample = ({ channel, kind }: ImportedChannel, windowStartMs: number) =>
  HashSet.has(SAMPLED_KINDS, kind) &&
  Option.exists(lastMessageMs(channel.lastMessageId), (ms) => ms >= windowStartMs);

interface ChannelAuthorsOptions {
  readonly page: ReadonlyArray<DiscordMessage>;
  readonly threads: ReadonlyArray<DiscordThread>;
  readonly windowStartMs: number;
}

export const channelAuthors = ({ page, threads, windowStartMs }: ChannelAuthorsOptions) =>
  Array.dedupe([
    ...Array.filterMap(page, (message) =>
      Option.liftPredicate(
        message.author.id,
        () => sampleClass(message) === "keep" && snowflakeToMs(message.id) >= windowStartMs,
      ),
    ),
    ...Array.filterMap(threads, ({ ownerId }) => ownerId),
  ]);

const newestAt = (times: ReadonlyArray<Option.Option<number>>) =>
  Array.match(Array.getSomes(times), {
    onEmpty: () => Option.none<Date>(),
    onNonEmpty: (present) => Option.some(new Date(Array.max(present, Order.number))),
  });

const threadMessages = (threads: ReadonlyArray<DiscordThread>) =>
  Number.sumAll(Array.map(threads, ({ messageCount }) => Option.getOrElse(messageCount, () => 0)));

const fullPageOldestMs = (page: ReadonlyArray<DiscordMessage>) =>
  Array.match(
    Array.map(page, ({ id }) => snowflakeToMs(id)),
    {
      onEmpty: () => Option.none<number>(),
      onNonEmpty: (times) =>
        Option.liftPredicate(
          Array.min(times, Order.number),
          () => times.length >= DISCORD_MESSAGES_PAGE_SIZE,
        ),
    },
  );

export interface ChannelEvidenceOptions {
  readonly channel: DiscordChannel;
  readonly kind: ChatImportChannelKind;
  readonly sample: Option.Option<ReadonlyArray<DiscordMessage>>;
  readonly threads: ReadonlyArray<DiscordThread>;
  readonly windowStartMs: number;
}

const fullCoverage = ({ channel, windowStartMs }: ChannelEvidenceOptions) =>
  new Date(Math.min(snowflakeToMs(channel.id), windowStartMs));

const postEvidence = (options: ChannelEvidenceOptions) => {
  const { channel, threads, windowStartMs } = options;
  const createdInWindow = Array.filter(threads, ({ id }) => snowflakeToMs(id) >= windowStartMs);

  return {
    sourceChannelId: channel.id,
    recentMessageCount: threadMessages(threads) + createdInWindow.length,
    sampledMessageCount: null,
    botMessageCount: null,
    humanAuthorCount: null,
    botNames: [],
    newestMessageAt: newestAt([
      lastMessageMs(channel.lastMessageId),
      ...Array.map(threads, (thread) => Option.some(threadNewestMs(thread))),
    ]),
    coveredSince: fullCoverage(options),
    postCount: threads.length,
  } satisfies ChannelActivityEvidence;
};

const messageEvidence = (options: ChannelEvidenceOptions) => {
  const { channel, sample, threads, windowStartMs } = options;
  const page = Option.getOrElse(sample, () => []);
  const summary = Option.match(sample, {
    onNone: () => EMPTY_ACTIVITY_SUMMARY,
    onSome: (messages) =>
      summarizeActivity(Array.filterMap(messages, toActivitySample), windowStartMs),
  });

  return {
    sourceChannelId: channel.id,
    ...summary,
    recentMessageCount: summary.sampledMessageCount + threadMessages(threads),
    newestMessageAt: newestAt([
      lastMessageMs(channel.lastMessageId),
      Option.map(summary.newestMessageAt, (date) => date.getTime()),
      ...Array.map(threads, (thread) => Option.some(threadNewestMs(thread))),
    ]),
    coveredSince: Option.match(fullPageOldestMs(page), {
      onNone: () => fullCoverage(options),
      onSome: (oldestMs) => new Date(oldestMs),
    }),
  } satisfies ChannelActivityEvidence;
};

export const channelEvidence = (options: ChannelEvidenceOptions) =>
  HashSet.has(POST_KINDS, options.kind) ? postEvidence(options) : messageEvidence(options);
