import { htmlToPlainText, type TiptapContentType } from "@reintersect/tiptap/isomorphic";
import { getSvelteExtensions } from "@reintersect/tiptap/svelte";
import { type ExtensionConfig, generateHTML, type JSONContent } from "@tiptap/core";

export const convertToMarkdown = (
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
