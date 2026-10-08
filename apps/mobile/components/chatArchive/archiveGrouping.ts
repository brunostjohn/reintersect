import type {
  ArchiveChannel,
  ArchiveMessage,
  ArchiveNeighbourOptions,
  ChatArchiveProvider,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Duration, Order } from "effect";
import { CLOCK_HOUR_OPTIONS } from "@/lib/calendarTime";

const GROUPING_WINDOW_MS = Duration.toMillis(Duration.minutes(5));

const ARCHIVE_WINDOW_MS = Duration.toMillis(Duration.days(90));

const DAY_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "long",
  day: "numeric",
});

const DAY_WITH_YEAR_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

const SHORT_DATE_FORMAT = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

const SHORT_DATE_WITH_YEAR_FORMAT = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const TIME_FORMAT = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
  ...CLOCK_HOUR_OPTIONS,
});

const sameLocalDay = (first: number, second: number) =>
  new Date(first).toDateString() === new Date(second).toDateString();

const sameLocalYear = (first: number, second: number) =>
  new Date(first).getFullYear() === new Date(second).getFullYear();

const authorKey = (message: ArchiveMessage) => message.authorId ?? message.authorSourceUserId;

export const archiveAuthorName = (
  { author }: Pick<ArchiveMessage, "author">,
  provider: ChatArchiveProvider,
) => author?.displayName || author?.realName || m.chat_archive_former_member({ provider });

export const startOfLocalDay = (at: number) => {
  const date = new Date(at);

  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

export const startsArchiveDay = ({ message, previous }: ArchiveNeighbourOptions) =>
  previous === undefined || !sameLocalDay(previous.createdAt, message.createdAt);

export const continuesArchiveGroup = ({ message, previous }: ArchiveNeighbourOptions) => {
  if (previous === undefined) return false;

  const elapsed = message.createdAt - previous.createdAt;
  const author = authorKey(message);

  return (
    author !== null &&
    author === authorKey(previous) &&
    message.sourceChannelId === previous.sourceChannelId &&
    elapsed >= 0 &&
    elapsed <= GROUPING_WINDOW_MS &&
    sameLocalDay(previous.createdAt, message.createdAt)
  );
};

export const formatArchiveDay = (createdAt: number, now: number) => {
  const today = new Date(now);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);

  if (sameLocalDay(createdAt, now)) return m.sidebar_chrome_day_group_today();
  if (sameLocalDay(createdAt, yesterday.getTime())) return m.sidebar_chrome_day_group_yesterday();

  return sameLocalYear(createdAt, now)
    ? DAY_FORMAT.format(createdAt)
    : DAY_WITH_YEAR_FORMAT.format(createdAt);
};

export const formatArchiveTime = (createdAt: number) => TIME_FORMAT.format(createdAt);

export const formatReplySummary = (message: ArchiveMessage, now: number) => {
  const count = m.common_counts_replies({ count: message.replyCount });

  if (message.latestReplyAt === null) return count;

  const date = sameLocalYear(message.latestReplyAt, now)
    ? SHORT_DATE_FORMAT.format(message.latestReplyAt)
    : SHORT_DATE_WITH_YEAR_FORMAT.format(message.latestReplyAt);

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

export const archiveWindow = (channels: ReadonlyArray<ArchiveChannel>) => {
  const newest = Array.reduce(channels, 0, (latest, channel) =>
    Math.max(latest, channel.newestMessageAt ?? 0),
  );
  const end = newest > 0 ? newest : Date.now();

  return { end, start: startOfLocalDay(end - ARCHIVE_WINDOW_MS) };
};
