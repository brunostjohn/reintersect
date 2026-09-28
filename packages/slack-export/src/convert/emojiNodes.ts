import type { EntityScope } from "./entities.ts";
import { makeCustomEmojiNode } from "@reintersect/tiptap/isomorphic";
import { Option, pipe } from "effect";
import { normalizeSlackEmojiName, parseShortcode } from "#emojiNames";
import { shortcodeToUnicode } from "./emoji.ts";
import { textNodes } from "./nodes.ts";

interface EmojiNodesOptions {
  readonly shortcode: string;
  readonly skinTone?: number;
  readonly scope: EntityScope;
}

export const emojiNodes = ({ shortcode, skinTone, scope }: EmojiNodesOptions) =>
  pipe(
    shortcodeToUnicode(shortcode, skinTone),
    Option.map((unicode) => textNodes(unicode, scope.marks)),
    Option.orElse(() =>
      pipe(
        normalizeSlackEmojiName(parseShortcode(shortcode).name),
        Option.flatMap((name) => Option.fromNullable(scope.context.customEmoji?.get(name))),
        Option.map(({ id, name }) => [makeCustomEmojiNode({ id, name })]),
      ),
    ),
    Option.getOrElse(() => textNodes(`:${shortcode}:`, scope.marks)),
  );
