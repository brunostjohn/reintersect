import type { TextRange } from "@reintersect/tiptap/isomorphic";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { JSONContent } from "@tiptap/core";
import type { EditTexts, StoryEditBlocks } from "./types.ts";
import {
  createTextAnchor,
  mentionAttrsOption,
  projectAnchorText,
  snapToWordBoundaries,
  TEXT_ANCHOR_EXACT_MAX_LENGTH,
} from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe, String } from "effect";

const WHITESPACE_RUN = /\s+/gu;

const storyJsonContent = (node: StoryNodeJson): JSONContent => ({
  type: node.type,
  attrs: node.attrs,
  text: node.text,
  marks: node.marks === undefined ? undefined : [...node.marks],
  content: node.content === undefined ? undefined : Array.map(node.content, storyJsonContent),
});

export const storyBlockText = (node: StoryNodeJson | null) =>
  pipe(
    Option.fromNullable(node),
    Option.map((block) => projectAnchorText(storyJsonContent(block)).trimEnd()),
    Option.filter((text) => String.isNonEmpty(text.trim())),
  );

const meaningText = (text: Option.Option<string>) =>
  Option.map(text, (value) => value.normalize("NFC").replace(WHITESPACE_RUN, " ").trim());

const sameMeaning = Option.getEquivalence(String.Equivalence);

export const editChangesMeaning = ({ before, after }: EditTexts) =>
  !sameMeaning(meaningText(before), meaningText(after));

const changedRange = (before: string, after: string) => {
  const left = Array.fromIterable(before);
  const right = Array.fromIterable(after);
  const limit = Math.min(left.length, right.length);
  const prefix = Option.getOrElse(
    Array.findFirstIndex(Array.take(right, limit), (point, index) => point !== left[index]),
    () => limit,
  );
  const tail = limit - prefix;
  const suffix = Option.getOrElse(
    Array.findFirstIndex(
      Array.take(Array.reverse(Array.drop(right, prefix)), tail),
      (point, index) => point !== left[left.length - 1 - index],
    ),
    () => tail,
  );

  return {
    start: Array.join(Array.take(right, prefix), "").length,
    end: after.length - Array.join(Array.takeRight(right, suffix), "").length,
  };
};

const aroundPoint = (text: string, { start, end }: TextRange) =>
  start < end
    ? { start, end }
    : { start: Math.max(0, start - 1), end: Math.min(text.length, end + 1) };

export const editAnchor = ({ before, after }: EditTexts) =>
  Option.flatMap(
    Option.filter(after, (text) => !Option.contains(before, text)),
    (text) => {
      const previous = Option.getOrElse(before, () => "");
      const span = snapToWordBoundaries({
        text,
        ...aroundPoint(text, changedRange(previous, text)),
      });

      return Option.liftPredicate(
        createTextAnchor({
          text,
          start: span.start,
          end: Math.min(span.end, span.start + TEXT_ANCHOR_EXACT_MAX_LENGTH),
        }),
        ({ exact }) => String.isNonEmpty(exact.trim()),
      );
    },
  );

const descendants = (node: StoryNodeJson): ReadonlyArray<StoryNodeJson> => [
  node,
  ...Array.flatMap(node.content ?? [], descendants),
];

const personMentionIds = (node: StoryNodeJson | null) =>
  pipe(
    Option.match(Option.fromNullable(node), {
      onNone: () => Array.empty<StoryNodeJson>(),
      onSome: descendants,
    }),
    Array.filterMap((each) =>
      pipe(
        Option.liftPredicate(each, ({ type }) => type === "mention"),
        Option.flatMap(({ attrs }) => mentionAttrsOption(attrs)),
        Option.filter(({ itemType }) => itemType === "person"),
        Option.map(({ id }): string => id),
      ),
    ),
    Array.dedupe,
  );

export const newMentionIds = ({ before, after }: StoryEditBlocks) =>
  Array.difference(personMentionIds(after), personMentionIds(before));
