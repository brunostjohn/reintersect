import type { EntityScope } from "./entities.ts";
import { customEmojiNodes, textNodes } from "@reintersect/chat-import/tiptap";
import { Option, pipe } from "effect";
import { normalizeSlackEmojiName, parseShortcode } from "#emojiNames";
import { shortcodeToUnicode } from "./emoji.ts";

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
        Option.flatMap((name) => customEmojiNodes(name, scope.context)),
      ),
    ),
    Option.getOrElse(() => textNodes(`:${shortcode}:`, scope.marks)),
  );
