import type { StoryMention } from "./storiesBrief";
import { Array, Option, Order, pipe, String } from "effect";

export type BriefSentenceSegment =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "story"; readonly mention: StoryMention };

interface TitleClaim {
  readonly start: number;
  readonly end: number;
  readonly mention: StoryMention;
}

interface ClaimOptions {
  readonly text: string;
  readonly mention: StoryMention;
  readonly claims: ReadonlyArray<TitleClaim>;
}

const ENDS_IN_WORD = /[\p{L}\p{M}\p{N}]$/u;

const STARTS_WITH_WORD = /^[\p{L}\p{M}\p{N}]/u;

const PATTERN_SYNTAX = /[\\^$.*+?()[\]{}|/]/g;

const byLongestTitle = Order.reverse(
  Order.mapInput(Order.number, ({ title }: StoryMention) => title.length),
);

const byStart = Order.mapInput(Order.number, ({ start }: TitleClaim) => start);

const titleSpans = (text: string, title: string) =>
  Array.filterMap(
    Array.fromIterable(text.matchAll(new RegExp(title.replace(PATTERN_SYNTAX, "\\$&"), "giu"))),
    (match) =>
      Option.map(Option.fromNullable(match.index), (start) => ({
        start,
        end: start + match[0].length,
      })),
  );

const claimOf = ({ text, mention, claims }: ClaimOptions) =>
  pipe(
    titleSpans(text, mention.title),
    Array.findFirst(
      ({ start, end }) =>
        !(
          ENDS_IN_WORD.test(text.slice(0, start)) ||
          STARTS_WITH_WORD.test(text.slice(end)) ||
          Array.some(claims, (claim) => start < claim.end && claim.start < end)
        ),
    ),
    Option.map(({ start, end }) => ({ start, end, mention })),
  );

const claimsIn = (text: string, mentions: ReadonlyArray<StoryMention>) =>
  pipe(
    Array.filter(mentions, ({ title }) => String.isNonEmpty(title)),
    Array.sort(byLongestTitle),
    Array.reduce(Array.empty<TitleClaim>(), (claims, mention) =>
      Option.match(claimOf({ text, mention, claims }), {
        onNone: () => claims,
        onSome: (claim) => Array.append(claims, claim),
      }),
    ),
    Array.sort(byStart),
  );

const textSegments = (text: string) =>
  String.isEmpty(text) ? [] : [{ kind: "text" as const, text }];

export const briefSentenceSegments = (text: string, mentions: ReadonlyArray<StoryMention>) => {
  const cut = Array.reduce(
    claimsIn(text, mentions),
    { segments: Array.empty<BriefSentenceSegment>(), cursor: 0 },
    ({ segments, cursor }, { start, end, mention }) => ({
      segments: [
        ...segments,
        ...textSegments(text.slice(cursor, start)),
        { kind: "story" as const, mention },
      ],
      cursor: end,
    }),
  );

  return [...cut.segments, ...textSegments(text.slice(cut.cursor))];
};
