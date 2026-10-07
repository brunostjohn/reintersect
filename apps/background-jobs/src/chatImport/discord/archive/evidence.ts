import type { ImportWindow } from "@reintersect/chat-import";
import type {
  DceArchiveChannel,
  DceChannelMessages,
  DiscordMessage,
} from "@reintersect/discord-export";
import type { ActivitySample, ChannelActivityEvidence } from "#chatImport/activityEvidence";
import type { SnapshotChannelRow } from "#chatImport/channels";
import { computeWindow, isInWindow } from "@reintersect/chat-import";
import { classifyDiscordMessage, SNOWFLAKE_ORDER } from "@reintersect/discord-export";
import { Array, Duration, HashSet, Option, pipe } from "effect";
import { summarizeActivity } from "#chatImport/activityEvidence";
import { POST_KINDS } from "#chatImport/discord/snapshot/channels";

const DAY_MS = Duration.toMillis(Duration.days(1));

const UNKNOWN_VISIBILITY_IS_PRIVATE = true;

interface ArchiveWindowOptions {
  readonly newestMessageMs: number | null;
  readonly nowMs: number;
  readonly windowDays: number;
}

export const archiveWindow = ({ newestMessageMs, nowMs, windowDays }: ArchiveWindowOptions) =>
  computeWindow({
    newestDate: Option.map(Option.fromNullable(newestMessageMs), (ms) =>
      new Date(ms).toISOString().slice(0, 10),
    ),
    fallbackMs: nowMs,
    windowDays: windowDays === 30 ? 30 : 90,
  });

const toActivitySample = (sourceChannelId: string, message: DiscordMessage) =>
  Option.map(
    Option.liftPredicate(classifyDiscordMessage(message), (verdict) => verdict !== "noise"),
    (verdict) =>
      ({
        sourceChannelId,
        atMs: message.timestampMs,
        isBot: verdict === "bot",
        authorId: Option.some(message.author.id),
        botName: Option.liftPredicate(message.author.displayName, () => verdict === "bot"),
      }) satisfies ActivitySample,
  );

const recentHumanAuthors = (messages: ReadonlyArray<DiscordMessage>) =>
  pipe(
    Array.filter(messages, (message) => classifyDiscordMessage(message) === "keep"),
    Array.map((message) => message.author.id),
    Array.dedupe,
    Array.sort(SNOWFLAKE_ORDER),
  );

const activeDays = (messages: ReadonlyArray<DiscordMessage>) =>
  HashSet.size(
    HashSet.fromIterable(
      Array.map(messages, ({ timestampMs }) => Math.floor(timestampMs / DAY_MS)),
    ),
  );

interface ArchiveChannelActivityOptions {
  readonly channel: DceArchiveChannel;
  readonly read: DceChannelMessages;
  readonly window: ImportWindow;
}

export const archiveChannelActivity = ({
  channel,
  read,
  window,
}: ArchiveChannelActivityOptions) => {
  const { sourceChannelId, kind } = channel.snapshot;
  const isRecent = (message: DiscordMessage) => isInWindow(message.timestampMs, window);
  const counted = Array.filter(
    [...read.messages, ...Array.flatMap(read.threads, ({ messages }) => messages)],
    (message) => classifyDiscordMessage(message) !== "noise",
  );
  const recent = Array.filter(counted, isRecent);
  const authors = recentHumanAuthors(recent);
  const summary = summarizeActivity(
    Array.filterMap(counted, (message) => toActivitySample(sourceChannelId, message)),
    window.startMs,
  );
  const posts = Array.filter(read.threads, ({ messages }) =>
    Array.some(
      messages,
      (message) => isRecent(message) && classifyDiscordMessage(message) !== "noise",
    ),
  );

  return {
    row: {
      ...channel.snapshot,
      isPrivate: UNKNOWN_VISIBILITY_IS_PRIVATE,
      memberSourceIds: authors,
      memberCount: Array.isNonEmptyReadonlyArray(authors) ? authors.length : null,
      membersUnknown: Array.isEmptyReadonlyArray(authors),
    } satisfies SnapshotChannelRow,
    evidence: {
      sourceChannelId,
      ...summary,
      recentMessageCount: recent.length,
      sampledMessageCount: recent.length,
      coveredSince: new Date(window.startMs),
      ...(HashSet.has(POST_KINDS, kind) ? { postCount: posts.length } : {}),
    } satisfies ChannelActivityEvidence,
    activeDaysInWindow: activeDays(recent),
  };
};
