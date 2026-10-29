import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryInlineLink } from "#stories/write/types";
import { Array, Data, RegExp as EffectRegExp, Option, Order, String } from "effect";

export type StoryLinkedPart = Data.TaggedEnum<{
  Text: { readonly text: string };
  Link: { readonly node: StoryNodeJson };
}>;

export const StoryLinkedPart = Data.taggedEnum<StoryLinkedPart>();

interface LinkMatch {
  readonly start: number;
  readonly end: number;
  readonly key: string;
  readonly node: StoryNodeJson;
}

interface PartsState {
  readonly cursor: number;
  readonly parts: ReadonlyArray<StoryLinkedPart>;
}

const NO_PARTS: PartsState = { cursor: 0, parts: [] };

const BY_LONGEST = Order.reverse(
  Order.mapInput(Order.number, ({ text }: StoryInlineLink) => text.length),
);

const BY_START = Order.mapInput(Order.number, ({ start }: LinkMatch) => start);

const phrasePattern = ({ text, matchCase }: StoryInlineLink) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])${EffectRegExp.escape(text)}(?![\\p{L}\\p{N}])`,
    matchCase ? "gu" : "giu",
  );

const nodeKey = (node: StoryNodeJson) => `${node.type}:${JSON.stringify(node.attrs ?? {})}`;

const overlaps = (left: LinkMatch, right: LinkMatch) =>
  left.start < right.end && right.start < left.end;

const firstFree = (text: string, link: StoryInlineLink, taken: ReadonlyArray<LinkMatch>) =>
  Array.findFirst(Array.fromIterable(text.matchAll(phrasePattern(link))), (match) => {
    const candidate = {
      start: match.index,
      end: match.index + match[0].length,
      key: nodeKey(link.node),
      node: link.node,
    };

    return !Array.some(taken, (each) => overlaps(each, candidate));
  });

const matchesIn = (text: string, links: ReadonlyArray<StoryInlineLink>) =>
  Array.reduce(
    Array.sort(
      Array.filter(links, ({ text: phrase }) => String.isNonEmpty(phrase.trim())),
      BY_LONGEST,
    ),
    Array.empty<LinkMatch>(),
    (taken, link) =>
      Array.some(taken, ({ key }) => key === nodeKey(link.node))
        ? taken
        : Option.match(firstFree(text, link, taken), {
            onNone: () => taken,
            onSome: (match) =>
              Array.append(taken, {
                start: match.index,
                end: match.index + match[0].length,
                key: nodeKey(link.node),
                node: link.node,
              }),
          }),
  );

const textPart = (text: string) =>
  Option.liftPredicate(StoryLinkedPart.Text({ text }), () => String.isNonEmpty(text));

export const linkedParts = (text: string, links: ReadonlyArray<StoryInlineLink>) => {
  const { cursor, parts } = Array.reduce(
    Array.sort(matchesIn(text, links), BY_START),
    NO_PARTS,
    (state, match): PartsState => ({
      cursor: match.end,
      parts: [
        ...state.parts,
        ...Option.toArray(textPart(text.slice(state.cursor, match.start))),
        StoryLinkedPart.Link({ node: match.node }),
      ],
    }),
  );

  return [...parts, ...Option.toArray(textPart(text.slice(cursor)))];
};
