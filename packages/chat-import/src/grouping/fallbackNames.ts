import type { NamedCircle, NamingChannel } from "./types.ts";
import { Array, Option, Order, pipe, Record } from "effect";
import { DEFAULT_CIRCLE_EMOJI } from "#proposal/deterministic";

const FALLBACK_SHARED_TOKENS = 3;

const FALLBACK_TOP_TOKENS = 2;

interface TokenScore {
  readonly token: string;
  readonly channels: number;
  readonly score: number;
}

const byTokenScore = Order.combineAll([
  Order.reverse(Order.mapInput(Order.boolean, (entry: TokenScore) => entry.channels > 1)),
  Order.reverse(Order.mapInput(Order.number, (entry: TokenScore) => entry.score)),
  Order.mapInput(Order.string, (entry: TokenScore) => entry.token),
]);

const titleCase = (tokens: ReadonlyArray<string>) =>
  Array.map(tokens, (token) => `${token.charAt(0).toUpperCase()}${token.slice(1)}`).join(" ");

const channelCounts = (tokenLists: ReadonlyArray<ReadonlyArray<string>>) =>
  pipe(
    tokenLists,
    Array.flatMap((tokens) => Array.dedupe(tokens)),
    Array.groupBy((token) => token),
    Record.map((hits) => hits.length),
  );

const sharedLeadingTokens = (tokenLists: ReadonlyArray<ReadonlyArray<string>>) =>
  Array.match(tokenLists, {
    onEmpty: () => Array.empty<string>(),
    onNonEmpty: ([first, ...rest]) =>
      Array.takeWhile(Array.take(first, FALLBACK_SHARED_TOKENS), (token, position) =>
        Array.every(rest, (tokens) => tokens[position] === token),
      ),
  });

const topTokens = (
  tokenLists: ReadonlyArray<ReadonlyArray<string>>,
  inverseFrequency: (token: string) => number,
) =>
  pipe(
    Record.toEntries(channelCounts(tokenLists)),
    Array.map(([token, channels]) => ({
      token,
      channels,
      score: channels * inverseFrequency(token),
    })),
    Array.sort(byTokenScore),
    Array.take(FALLBACK_TOP_TOKENS),
    Array.map((entry) => entry.token),
  );

export const inverseChannelFrequency = (tokenLists: ReadonlyArray<ReadonlyArray<string>>) => {
  const channelsWith = channelCounts(tokenLists);

  return (token: string) =>
    Math.log(
      tokenLists.length /
        Option.getOrElse(Record.get(channelsWith, token), () => tokenLists.length),
    );
};

export interface FallbackCircleOptions {
  readonly communityId: number;
  readonly tokenLists: ReadonlyArray<ReadonlyArray<string>>;
  readonly channels: ReadonlyArray<NamingChannel>;
  readonly inverseFrequency: (token: string) => number;
  readonly category?: string;
}

export const fallbackCircle = ({
  communityId,
  tokenLists,
  channels,
  inverseFrequency,
  category,
}: FallbackCircleOptions): NamedCircle => {
  const words = pipe(
    Option.liftPredicate(sharedLeadingTokens(tokenLists), Array.isNonEmptyReadonlyArray),
    Option.orElse(() =>
      pipe(
        Option.fromNullable(category),
        Option.map((name) => name.split(" ")),
        Option.filter((parts) => parts.length <= FALLBACK_SHARED_TOKENS),
      ),
    ),
    Option.orElse(() =>
      Option.liftPredicate(topTokens(tokenLists, inverseFrequency), Array.isNonEmptyReadonlyArray),
    ),
  );
  const firstChannelName = Option.match(Array.head(channels), {
    onNone: () => "",
    onSome: (channel) => channel.name,
  });

  return {
    communityId,
    name: Option.match(words, { onNone: () => firstChannelName, onSome: titleCase }),
    emoji: DEFAULT_CIRCLE_EMOJI,
    description: pipe(
      Array.appendAll(
        Array.map(channels, (channel) => channel.purpose),
        Array.map(channels, (channel) => channel.topic),
      ),
      Array.findFirst((text) => text.length > 0),
      Option.getOrElse(() => ""),
    ),
    kind: "team",
    coherent: false,
  };
};
