import type { FakeSlackMessage } from "./workspace";
import { Array, Option, Order, pipe } from "effect";

const DEFAULT_COUNT = 20;

const MAX_COUNT = 100;

const FIRST_CURSOR = "*";

const CURSOR_PREFIX = "offset:";

const DAY_SECONDS = 86_400;

const IN_CHANNEL = /(?:^|\s)in:#(\S+)/;

const AFTER_DATE = /(?:^|\s)after:(\d{4}-\d{2}-\d{2})/;

const byTimestamp = Order.mapInput(Order.string, (message: FakeSlackMessage) => message.ts);

const positiveInteger = (raw: string | undefined, fallback: number) =>
  pipe(
    Option.fromNullable(raw),
    Option.map(Number),
    Option.filter((value) => Number.isSafeInteger(value) && value > 0),
    Option.getOrElse(() => fallback),
  );

const encodeCursor = (offset: number) =>
  Buffer.from(`${CURSOR_PREFIX}${offset}`).toString("base64");

const decodeCursor = (cursor: string) =>
  cursor === FIRST_CURSOR
    ? Option.some(0)
    : pipe(
        Option.some(Buffer.from(cursor, "base64").toString("utf8")),
        Option.filter((decoded) => decoded.startsWith(CURSOR_PREFIX)),
        Option.map((decoded) => Number(decoded.slice(CURSOR_PREFIX.length))),
        Option.filter((offset) => Number.isSafeInteger(offset) && offset >= 0),
      );

const allows = <A>(filter: Option.Option<A>, predicate: (value: A) => boolean) =>
  Option.match(filter, { onNone: () => true, onSome: predicate });

const matching = (messages: ReadonlyArray<FakeSlackMessage>, query: string) => {
  const channelName = Option.fromNullable(IN_CHANNEL.exec(query)?.[1]);
  const afterSeconds = pipe(
    Option.fromNullable(AFTER_DATE.exec(query)?.[1]),
    Option.map((date) => Date.parse(`${date}T00:00:00Z`) / 1000 + DAY_SECONDS),
  );

  return Array.filter(
    messages,
    (message) =>
      allows(channelName, (name) => message.channel.name === name) &&
      allows(afterSeconds, (after) => Number.parseInt(message.ts, 10) >= after),
  );
};

interface FakeSearchOptions {
  readonly params: Map<string, string>;
  readonly messages: ReadonlyArray<FakeSlackMessage>;
}

export const searchFakeSlackMessages = ({ params, messages }: FakeSearchOptions) => {
  const query = params.get("query") ?? "";
  const count = Math.min(positiveInteger(params.get("count"), DEFAULT_COUNT), MAX_COUNT);
  const cursor = Option.fromNullable(params.get("cursor"));
  const offset = Option.match(cursor, {
    onNone: () => Option.some((positiveInteger(params.get("page"), 1) - 1) * count),
    onSome: decodeCursor,
  });

  if (Option.isNone(offset)) return { ok: false as const, error: "invalid_cursor" };

  const sorted = Array.sort(
    matching(messages, query),
    params.get("sort_dir") === "asc" ? byTimestamp : Order.reverse(byTimestamp),
  );
  const total = sorted.length;
  const matches = sorted.slice(offset.value, offset.value + count);
  const page = Math.floor(offset.value / count) + 1;
  const pages = Math.max(1, Math.ceil(total / count));
  const nextOffset = offset.value + count;

  return {
    ok: true as const,
    query,
    messages: {
      total,
      matches,
      paging: { count, total, page, pages },
      pagination: {
        total_count: total,
        page,
        per_page: count,
        page_count: pages,
        first: offset.value + 1,
        last: offset.value + matches.length,
      },
    },
    response_metadata: {
      next_cursor: Option.isSome(cursor) && nextOffset < total ? encodeCursor(nextOffset) : "",
    },
  };
};
