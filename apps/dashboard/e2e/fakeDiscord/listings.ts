import type { FakeDiscordHistory } from "./history";
import type { FakeDiscordThread } from "./wire";
import { Array, Option, Order, pipe } from "effect";
import { FAKE_DISCORD_MEMBERS, isFakeDiscordChannel } from "./guild";

const NEWEST_ID_FIRST = Order.reverse(Order.mapInput(Order.bigint, (id: string) => BigInt(id)));

const BY_NEWEST_ID = Order.mapInput(NEWEST_ID_FIRST, ({ id }: { readonly id: string }) => id);

const BY_NEWEST_ARCHIVE = Order.reverse(
  Order.mapInput(Order.number, (thread: FakeDiscordThread) =>
    Date.parse(thread.thread_metadata.archive_timestamp),
  ),
);

const BY_USER_ID = Order.mapInput(Order.bigint, ({ user }: { readonly user: { id: string } }) =>
  BigInt(user.id),
);

interface LimitOptions {
  readonly query: URLSearchParams;
  readonly fallback: number;
  readonly max: number;
}

const limitOf = ({ query, fallback, max }: LimitOptions) =>
  pipe(
    Option.fromNullable(query.get("limit")),
    Option.map(Number),
    Option.filter(Number.isInteger),
    Option.getOrElse(() => fallback),
    (limit) => Math.min(Math.max(limit, 1), max),
  );

const cursorOf = <A>(query: URLSearchParams, name: string, parse: (raw: string) => A) =>
  Option.map(Option.fromNullable(query.get(name)), parse);

const beforeCursor = <A>(cursor: Option.Option<A>, isBefore: (cursor: A) => boolean) =>
  Option.match(cursor, { onNone: () => true, onSome: isBefore });

interface ListingOptions {
  readonly history: FakeDiscordHistory;
  readonly channelId: string;
  readonly query: URLSearchParams;
}

const messagesIn = (history: FakeDiscordHistory, channelId: string) =>
  Array.sort(
    Array.filter(history.messages, (message) => message.channel_id === channelId),
    BY_NEWEST_ID,
  );

export const isKnownChannel = (history: FakeDiscordHistory, channelId: string) =>
  isFakeDiscordChannel(channelId) || Array.some(history.threads, ({ id }) => id === channelId);

export const findMessage = (history: FakeDiscordHistory, channelId: string, messageId: string) =>
  Array.findFirst(
    history.messages,
    (message) => message.channel_id === channelId && message.id === messageId,
  );

export const lastMessageId = (history: FakeDiscordHistory) => (channelId: string) =>
  pipe(
    Array.filter(history.threads, (thread) => thread.parent_id === channelId),
    Array.map(({ id }) => id),
    Array.appendAll(Array.map(messagesIn(history, channelId), ({ id }) => id)),
    Array.sort(NEWEST_ID_FIRST),
    Array.head,
  );

export const listMessages = ({ history, channelId, query }: ListingOptions) => {
  const before = cursorOf(query, "before", BigInt);

  return Array.take(
    Array.filter(messagesIn(history, channelId), ({ id }) =>
      beforeCursor(before, (cursor) => BigInt(id) < cursor),
    ),
    limitOf({ query, fallback: 50, max: 100 }),
  );
};

export const activeThreads = (history: FakeDiscordHistory) => ({
  threads: Array.filter(history.threads, (thread) => !thread.thread_metadata.archived),
  members: [],
});

interface ArchivedThreadsOptions extends ListingOptions {
  readonly visibility: "public" | "private";
}

export const listArchivedThreads = ({
  history,
  channelId,
  query,
  visibility,
}: ArchivedThreadsOptions) => {
  const before = cursorOf(query, "before", Date.parse);
  const limit = limitOf({ query, fallback: 50, max: 100 });
  const archived = pipe(
    history.threads,
    Array.filter(
      (thread) =>
        thread.parent_id === channelId &&
        thread.thread_metadata.archived &&
        thread.type === (visibility === "private" ? 12 : 11) &&
        beforeCursor(
          before,
          (cursor) => Date.parse(thread.thread_metadata.archive_timestamp) < cursor,
        ),
    ),
    Array.sort(BY_NEWEST_ARCHIVE),
  );

  return { threads: Array.take(archived, limit), members: [], has_more: archived.length > limit };
};

export const listMembers = (query: URLSearchParams) => {
  const after = Option.getOrElse(cursorOf(query, "after", BigInt), () => 0n);

  return Array.take(
    Array.filter(
      Array.sort(FAKE_DISCORD_MEMBERS, BY_USER_ID),
      ({ user }) => BigInt(user.id) > after,
    ),
    limitOf({ query, fallback: 1, max: 1000 }),
  );
};
