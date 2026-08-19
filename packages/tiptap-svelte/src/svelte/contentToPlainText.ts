import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import { htmlToPlainText } from "@reintersect/tiptap/isomorphic";
import { type ExtensionConfig, generateHTML, type JSONContent } from "@tiptap/core";
import { getSvelteExtensions } from "#svelte/editor/extensions.ts";

/**
 * `htmlToPlainText` strips tags without substituting anything, which joins adjacent blocks —
 * "…never fired." and "Next…" become "fired.Next". It cannot gain a separator itself because post
 * id slugs are re-derived from it and length-compared, so the boundary is inserted here.
 */
const BLOCK_BOUNDARY = /<\/(?:p|div|h[1-6]|li|blockquote|pre|figcaption|td|th|tr)>|<br\s*\/?>/gi;

export const contentToPlainText = (
  content: JSONContent,
  type: TiptapContentType,
  options?: ExtensionConfig,
) => {
  const html = generateHTML(
    content,
    getSvelteExtensions({
      type,
      contexts: new Map(),
      config: {
        editable: false,
        ...options,
      },
    }),
  );

  return htmlToPlainText(html.replace(BLOCK_BOUNDARY, "$& "))
    .replace(/\s{2,}/gu, " ")
    .trim();
};
