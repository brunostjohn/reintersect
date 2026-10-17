import type { JSONContent } from "@tiptap/core";
import type { CustomEmojiItem } from "./types";
import { CUSTOM_EMOJI_SHORTCODE_PATTERN } from "@reintersect/effect/schema/customEmoji";
import { makeCustomEmojiNode } from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe } from "effect";

const SHORTCODE_TOKENS = new RegExp(CUSTOM_EMOJI_SHORTCODE_PATTERN.source, "gi");

const SHORTCODE_PROBE = new RegExp(CUSTOM_EMOJI_SHORTCODE_PATTERN.source, "i");

const OPAQUE_NODE_TYPES: ReadonlySet<string> = new Set(["codeBlock"]);

const OPAQUE_MARK_TYPES: ReadonlySet<string> = new Set(["code", "link"]);

interface ShortcodeMatch {
  readonly index: number;
  readonly length: number;
  readonly item: CustomEmojiItem;
}

export const customEmojiByName = (items: ReadonlyArray<CustomEmojiItem>) =>
  new Map(
    Array.flatMap(items, (item) =>
      Array.map([item.name, ...item.aliases], (name) => [name.toLowerCase(), item] as const),
    ),
  );

const textPiece = (source: JSONContent, text: string): JSONContent[] =>
  text === "" ? [] : [{ ...source, text }];

const withMarksOf = (node: JSONContent, source: JSONContent) =>
  source.marks === undefined ? node : { ...node, marks: source.marks };

const isOpaqueText = (node: JSONContent) =>
  node.marks?.some((mark) => OPAQUE_MARK_TYPES.has(mark.type)) ?? false;

const resolveText = (node: JSONContent, byName: ReadonlyMap<string, CustomEmojiItem>) => {
  const text = node.text ?? "";
  const matches = Array.filterMap(Array.fromIterable(text.matchAll(SHORTCODE_TOKENS)), (match) =>
    pipe(
      Option.fromNullable(match[1]),
      Option.flatMap((name) => Option.fromNullable(byName.get(name.toLowerCase()))),
      Option.map(
        (item): ShortcodeMatch => ({
          index: match.index ?? 0,
          length: match[0].length,
          item,
        }),
      ),
    ),
  );

  if (matches.length === 0) return [node];

  const split = Array.reduce(
    matches,
    { cursor: 0, nodes: Array.empty<JSONContent>() },
    (state, match) => ({
      cursor: match.index + match.length,
      nodes: [
        ...state.nodes,
        ...textPiece(node, text.slice(state.cursor, match.index)),
        withMarksOf(makeCustomEmojiNode({ id: match.item.id, name: match.item.name }), node),
      ],
    }),
  );

  return [...split.nodes, ...textPiece(node, text.slice(split.cursor))];
};

export const hasCustomEmojiShortcode = (node: JSONContent): boolean =>
  node.content !== undefined &&
  !OPAQUE_NODE_TYPES.has(node.type ?? "") &&
  Array.some(node.content, (child) =>
    child.type === "text"
      ? !isOpaqueText(child) && SHORTCODE_PROBE.test(child.text ?? "")
      : hasCustomEmojiShortcode(child),
  );

interface ResolveCustomEmojiShortcodesOptions {
  readonly content: JSONContent;
  readonly items: ReadonlyArray<CustomEmojiItem>;
}

export const resolveCustomEmojiShortcodes = ({
  content,
  items,
}: ResolveCustomEmojiShortcodesOptions) => {
  const byName = customEmojiByName(items);

  const visit = (node: JSONContent): JSONContent =>
    node.content === undefined || OPAQUE_NODE_TYPES.has(node.type ?? "")
      ? node
      : {
          ...node,
          content: Array.flatMap(node.content, (child) =>
            child.type === "text" && !isOpaqueText(child)
              ? resolveText(child, byName)
              : [visit(child)],
          ),
        };

  return byName.size === 0 ? content : visit(content);
};
