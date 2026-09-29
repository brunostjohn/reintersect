import type { JSONContent } from "@tiptap/core";
import type { ShortcodeCustomEmoji, TextMatch } from "./types";
import { CUSTOM_EMOJI_SHORTCODE_PATTERN } from "@reintersect/effect/schema";
import { Array, Option, pipe } from "effect";
import { makeCustomEmojiNode } from "#isomorphic/customEmoji/attrs.ts";
import { standardEmojiName } from "#isomorphic/emoji.ts";
import { emojiCharacterSegments } from "./documentEmoji";
import { flatMapDocumentText, hasMark, splitTextAtMatches, textNodeWith } from "./documentText";

interface ResolveEmojiShortcodesOptions {
  readonly document: JSONContent;
  readonly customEmoji: ReadonlyMap<string, ShortcodeCustomEmoji>;
}

const SHORTCODE_TOKENS = new RegExp(CUSTOM_EMOJI_SHORTCODE_PATTERN.source, "gi");

const emojiNode = (name: string): JSONContent => ({ type: "emoji", attrs: { name } });

const withMarksOf = (node: JSONContent, source: JSONContent) =>
  source.marks === undefined ? node : { ...node, marks: source.marks };

const shortcodeNode = (name: string, customEmoji: ReadonlyMap<string, ShortcodeCustomEmoji>) =>
  pipe(
    Option.fromNullable(customEmoji.get(name.toLowerCase())),
    Option.map(makeCustomEmojiNode),
    Option.orElse(() => Option.map(standardEmojiName(name), emojiNode)),
  );

const shortcodeMatches = (text: string, customEmoji: ReadonlyMap<string, ShortcodeCustomEmoji>) =>
  pipe(
    text.matchAll(SHORTCODE_TOKENS),
    Array.fromIterable,
    Array.filterMap((match) =>
      pipe(
        Option.fromNullable(match[1]),
        Option.flatMap((name) => shortcodeNode(name, customEmoji)),
        Option.map(
          (value): TextMatch<JSONContent> => ({
            index: match.index,
            length: match[0].length,
            value,
          }),
        ),
      ),
    ),
  );

const characterNodes = (node: JSONContent, text: string) =>
  Array.flatMap(emojiCharacterSegments(text), (segment) =>
    segment.kind === "text"
      ? textNodeWith(node, segment.text)
      : [withMarksOf(emojiNode(segment.value), node)],
  );

export const resolveEmojiShortcodes = ({ document, customEmoji }: ResolveEmojiShortcodesOptions) =>
  flatMapDocumentText({
    document,
    transform: (node, text) => {
      if (hasMark(node, "link")) return [node];

      return Array.flatMap(
        splitTextAtMatches(text, shortcodeMatches(text, customEmoji)),
        (segment) =>
          segment.kind === "text"
            ? characterNodes(node, segment.text)
            : [withMarksOf(segment.value, node)],
      );
    },
  });
