import type { TiptapContentType } from "#isomorphic/index.ts";
import { type ExtensionConfig, generateHTML, type JSONContent } from "@tiptap/core";
import { htmlToPlainText } from "#isomorphic/index.ts";
import { getSvelteExtensions } from "#svelte/editor/extensions.ts";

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

  return htmlToPlainText(html);
};
