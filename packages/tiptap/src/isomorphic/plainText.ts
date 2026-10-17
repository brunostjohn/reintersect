import { decodeHtmlEntities, type JSONContent } from "@tiptap/core";
import { INTEGRATION_BLOCK, integrationBlockText } from "#isomorphic/integrationBlock/attrs.ts";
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

const INLINE_LEAF_TYPES = new Set(["text", "hardBreak", "emoji", "mention"]);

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
  if (node.type === INTEGRATION_BLOCK) return integrationBlockText(node.attrs);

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
  return collectPlainText(content, new Set(ignoreBlocks)).replace(/\s+/g, " ").trim();
};
