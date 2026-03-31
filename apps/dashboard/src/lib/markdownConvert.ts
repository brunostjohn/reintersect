import { type ExtensionType, getExtensions } from "@reintersect/ui/extensions";
import { type ExtensionConfig, generateHTML, type JSONContent } from "@tiptap/core";

export const convertToMarkdown = (
  content: JSONContent,
  type: ExtensionType,
  options?: ExtensionConfig,
) => {
  const html = generateHTML(
    content,
    getExtensions(type, new Map(), {
      editable: false,
      autofocus: false,
      smallerHeadings: true,
      disableDragHandle: true,
      disableDefaultExtensions: false,
      ...options,
    }),
  );

  return html.replace(/<[^>]+>/g, "");
};
