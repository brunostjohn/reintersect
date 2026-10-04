import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { m } from "@reintersect/copy/messages";
import { Array, Order } from "effect";

export type ArchiveMessage = QueryResultType<typeof queries.chatArchive.feed>[number];

export type ArchiveFile = ArchiveMessage["files"][number];

export const ARCHIVE_GROUPING_WINDOW_MS = 300_000;

export interface ArchiveGroupingCandidate {
  createdAt: number;
  authorId: string | null;
  authorSourceUserId: string | null;
  sourceChannelId: string;
}

export type ArchiveNeighbour = ArchiveGroupingCandidate | null | undefined;

interface ArchiveNeighbourOptions {
  message: ArchiveGroupingCandidate;
  previous: ArchiveNeighbour;
}

const DAY_FORMAT = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
});

const DAY_WITH_YEAR_FORMAT = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

const SHORT_DATE_FORMAT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

const SHORT_DATE_WITH_YEAR_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const sameLocalDay = (first: number, second: number) =>
  new Date(first).toDateString() === new Date(second).toDateString();

const sameLocalYear = (first: number, second: number) =>
  new Date(first).getFullYear() === new Date(second).getFullYear();

const authorKey = (message: ArchiveGroupingCandidate) =>
  message.authorId ?? message.authorSourceUserId;

export const startsArchiveDay = ({ message, previous }: ArchiveNeighbourOptions) => {
  if (previous === undefined) return true;
  if (previous === null) return false;

  return !sameLocalDay(previous.createdAt, message.createdAt);
};

export const continuesArchiveGroup = ({ message, previous }: ArchiveNeighbourOptions) => {
  if (previous === undefined) return false;
  if (previous === null) return true;

  const elapsed = message.createdAt - previous.createdAt;
  const author = authorKey(message);

  return (
    author !== null &&
    author === authorKey(previous) &&
    message.sourceChannelId === previous.sourceChannelId &&
    elapsed >= 0 &&
    elapsed <= ARCHIVE_GROUPING_WINDOW_MS &&
    sameLocalDay(previous.createdAt, message.createdAt)
  );
};

interface ArchiveDateOptions {
  createdAt: number;
  now: number;
}

export const formatArchiveDay = ({ createdAt, now }: ArchiveDateOptions) => {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);

  if (sameLocalDay(createdAt, now)) return "Today";
  if (sameLocalDay(createdAt, yesterday.getTime())) return "Yesterday";

  return sameLocalYear(createdAt, now)
    ? DAY_FORMAT.format(createdAt)
    : DAY_WITH_YEAR_FORMAT.format(createdAt);
};

interface ReplySummaryOptions {
  replyCount: number;
  latestReplyAt: number | null;
  now: number;
}

export const formatReplySummary = ({ replyCount, latestReplyAt, now }: ReplySummaryOptions) => {
  const count = m.common_counts_replies({ count: replyCount });

  if (latestReplyAt === null) return count;

  const date = sameLocalYear(latestReplyAt, now)
    ? SHORT_DATE_FORMAT.format(latestReplyAt)
    : SHORT_DATE_WITH_YEAR_FORMAT.format(latestReplyAt);

  return m.chat_archive_reply_summary_last({ replies: count, date });
};

export const sortArchiveChannelIds = (ids: ReadonlyArray<string>) =>
  Array.sort(Array.dedupe(ids), Order.string);

interface ChannelLabelOptions {
  channelCount: number;
  selectedCount: number;
}

export const showsArchiveChannelLabel = ({ channelCount, selectedCount }: ChannelLabelOptions) =>
  selectedCount === 0 ? channelCount > 1 : selectedCount > 1;
