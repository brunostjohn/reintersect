import { decodeHtmlEntities, type JSONContent } from "@tiptap/core";
import { HashMap, Option } from "effect";
import { INTEGRATION_BLOCK, integrationBlockText } from "#isomorphic/integrationBlock/attrs.ts";
import { STORY_NODE, STORY_TEXTLESS_NODE_TYPES } from "#isomorphic/story/attrs.ts";
import { VOICE_MEMO, voiceMemoAttrsOption, voiceMemoText } from "#isomorphic/voiceMemo/attrs.ts";
import { emojiNameToNative } from "./emoji";

/**
 * Strips tags from serialized Tiptap HTML and decodes entities so the result is true plain text.
 * Must stay identical between browser and server — post id validation re-derives the title slug
 * server-side and compares lengths (see assertPostIdValid in utils/posts.ts).
 *
 * `&nbsp;` is replaced before entity decoding so a user-typed literal "&nbsp;" (serialized as
 * "&amp;nbsp;") survives as text. The trailing U+00A0 normalization converges browser and
 * happy-dom serializations, which differ in whether they emit the entity or the raw character.
 */
export const htmlToPlainText = (html: string) =>
  decodeHtmlEntities(html.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ")).replace(/\u00A0/g, " ");

const INLINE_LEAF_TYPES = new Set([
  "text",
  "hardBreak",
  "emoji",
  "mention",
  STORY_NODE.hiddenInline,
]);

const BLOCK_ATOM_TEXT = HashMap.fromIterable<string | undefined, (attrs: unknown) => string>([
  [INTEGRATION_BLOCK, integrationBlockText],
  [
    VOICE_MEMO,
    (attrs) =>
      Option.match(voiceMemoAttrsOption(attrs), { onNone: () => "", onSome: voiceMemoText }),
  ],
]);

const collectPlainText = (node: JSONContent, ignoredBlocks: ReadonlySet<string>): string => {
  if (ignoredBlocks.has(node.type ?? "")) return "";
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return " ";
  if (node.type === "emoji") {
    const name = node.attrs?.name;
    return typeof name === "string" ? emojiNameToNative(name) : "";
  }
  if (node.type === "mention") {
    const label = node.attrs?.text ?? node.attrs?.id;
    return typeof label === "string" ? `@${label}` : "";
  }

  const atomText = HashMap.get(BLOCK_ATOM_TEXT, node.type);
  if (Option.isSome(atomText)) return atomText.value(node.attrs);

  const children = node.content ?? [];
  const separator = children.some((child) => !INLINE_LEAF_TYPES.has(child.type ?? "")) ? " " : "";
  return children.map((child) => collectPlainText(child, ignoredBlocks)).join(separator);
};

export interface PlainTextOptions {
  readonly ignoreBlocks?: ReadonlyArray<string>;
}

export const plainTextFromContent = (
  content: JSONContent | null | undefined,
  { ignoreBlocks = [] }: PlainTextOptions = {},
): string => {
  if (!content) return "";
  return collectPlainText(content, new Set([...STORY_TEXTLESS_NODE_TYPES, ...ignoreBlocks]))
    .replace(/\s+/g, " ")
    .trim();
};
