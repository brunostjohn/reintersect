import type { ChannelShape, ShapeMessage } from "./types.ts";
import { Array, HashMap, HashSet, Number, Option, Order, pipe } from "effect";
import { EXCHANGE_WINDOW_MS, SHAPE_TOP_AUTHORS } from "./constants.ts";

const byTime = Order.mapInput(Order.number, ({ atMs }: ShapeMessage) => atMs);

const authorCounts = (messages: ReadonlyArray<ShapeMessage>) =>
  Array.reduce(messages, HashMap.empty<string, number>(), (counts, { authorId }) =>
    HashMap.modifyAt(counts, authorId, (count) =>
      Option.some(Option.getOrElse(count, () => 0) + 1),
    ),
  );

const median = (values: ReadonlyArray<number>) =>
  pipe(
    Array.sort(values, Order.number),
    (sorted) => Array.get(sorted, Math.floor(sorted.length / 2)),
    Option.getOrElse(() => 0),
  );

const share = (part: number, whole: number) => (whole === 0 ? 0 : part / whole);

const exchanges = (topLevel: ReadonlyArray<ShapeMessage>) =>
  pipe(
    Array.zip(topLevel, Array.drop(topLevel, 1)),
    Array.filter(
      ([previous, next]) =>
        previous.authorId !== next.authorId && next.atMs - previous.atMs <= EXCHANGE_WINDOW_MS,
    ),
  ).length;

export const channelShape = (messages: ReadonlyArray<ShapeMessage>): ChannelShape => {
  const [topLevel, replies] = pipe(
    Array.sort(messages, byTime),
    Array.partition(({ isReply }) => isReply),
  );
  const posters = authorCounts(topLevel);
  const posterIds = HashSet.fromIterable(HashMap.keys(posters));
  const people = HashSet.union(
    posterIds,
    HashSet.fromIterable(HashMap.keys(authorCounts(replies))),
  );
  const topAuthors = pipe(
    Array.fromIterable(HashMap.values(posters)),
    Array.sort(Order.reverse(Order.number)),
    Array.take(SHAPE_TOP_AUTHORS),
    Number.sumAll,
  );

  return {
    sampledMessages: messages.length,
    topLevelMessages: topLevel.length,
    topLevelAuthors: HashSet.size(posterIds),
    topAuthorsShare: share(topAuthors, topLevel.length),
    people: HashSet.size(people),
    replyOnlyPeople: HashSet.size(HashSet.difference(people, posterIds)),
    exchangeShare: share(exchanges(topLevel), Math.max(0, topLevel.length - 1)),
    medianTopLevelChars: median(Array.map(topLevel, ({ chars }) => chars)),
    threadReplies: replies.length,
  };
};
