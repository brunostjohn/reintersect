import { ExtensionConfig, JSONContent } from "@tiptap/core";
import { generateHTML } from "@tiptap/html/server";
import { type ExtensionType, getExtensions } from "@reintersect/ui/extensions";
import { NodeHtmlMarkdown } from "node-html-markdown";

const nhm = new NodeHtmlMarkdown();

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

  return nhm.translate(html);
};

export const convertToMarkdownConsistentWithBrowser = (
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
