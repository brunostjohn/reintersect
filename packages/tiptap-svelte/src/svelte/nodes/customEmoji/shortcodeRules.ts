import type { ExtendedRegExpMatchArray, Range } from "@tiptap/core";
import type { NodeType } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import type { CustomEmojiRecord } from "./adapter.ts";
import { InputRule, PasteRule } from "@tiptap/core";
import { Array, Option, pipe } from "effect";

export type CustomEmojiLookup = (name: string) => CustomEmojiRecord | undefined;

export interface CustomEmojiRuleOptions {
  readonly type: NodeType;
  readonly lookup: CustomEmojiLookup;
}

interface ReplaceShortcodeOptions {
  readonly state: EditorState;
  readonly range: Range;
  readonly match: ExtendedRegExpMatchArray;
}

const TRAILING_SHORTCODE = /(^|\s)(:([a-z0-9_-]{2,32}):)$/;
const SHORTCODES = /(^|\s)(:([a-z0-9_-]{2,32}):)/g;

const knownShortcode = (lookup: CustomEmojiLookup) => (match: RegExpMatchArray) =>
  pipe(
    Option.fromNullable(lookup(match[3])),
    Option.map((record) => ({
      index: (match.index ?? 0) + match[1].length,
      text: match[2],
      data: { record },
    })),
  );

const replaceShortcode =
  (type: NodeType) =>
  ({ state, range, match }: ReplaceShortcodeOptions) => {
    const record: CustomEmojiRecord | undefined = match.data?.record;

    return Option.match(Option.fromNullable(record), {
      onNone: () => null,
      onSome: ({ id, name }) => {
        state.tr.replaceWith(range.from, range.to, type.create({ id, name }));
      },
    });
  };

export const createCustomEmojiInputRule = ({ type, lookup }: CustomEmojiRuleOptions) =>
  new InputRule({
    find: (text) =>
      pipe(
        Option.fromNullable(TRAILING_SHORTCODE.exec(text)),
        Option.flatMap(knownShortcode(lookup)),
        Option.getOrNull,
      ),
    handler: replaceShortcode(type),
  });

export const createCustomEmojiPasteRule = ({ type, lookup }: CustomEmojiRuleOptions) =>
  new PasteRule({
    find: (text) =>
      Array.filterMap(Array.fromIterable(text.matchAll(SHORTCODES)), knownShortcode(lookup)),
    handler: replaceShortcode(type),
  });
