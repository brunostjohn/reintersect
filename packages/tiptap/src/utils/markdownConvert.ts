import type { JSONContent } from "@tiptap/core";
import type { TiptapContentType } from "@/isomorphic";
import { generateHTML } from "@tiptap/html/server";
import { NodeHtmlMarkdown } from "node-html-markdown";
import { getServerExtensions } from "@/server";

const nhm = new NodeHtmlMarkdown();

export const __convertToMarkdown = (content: JSONContent, type: TiptapContentType) => {
  const html = generateHTML(content, getServerExtensions({ type }));

  return nhm.translate(html);
};

export const convertToMarkdownConsistentWithBrowser = (
  content: JSONContent,
  type: TiptapContentType,
) => {
  const html = generateHTML(content, getServerExtensions({ type }));

  return html.replace(/<[^>]+>/g, "");
};
