import type { JSONContent } from "@tiptap/core";
import type { TiptapContentType } from "#isomorphic/index.ts";
import { generateHTML } from "@tiptap/html/server";
import { NodeHtmlMarkdown } from "node-html-markdown";
import { htmlToPlainText } from "#isomorphic/index.ts";
import { getServerExtensions } from "#server/index.ts";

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

  return htmlToPlainText(html);
};

// Pre-entity-decoding derivation kept only so post ids minted by stale clients (bundled desktop
// builds) still validate. Delete once those clients have rolled out.
export const convertToMarkdownConsistentWithBrowserLegacy = (
  content: JSONContent,
  type: TiptapContentType,
) => {
  const html = generateHTML(content, getServerExtensions({ type }));

  return html.replace(/<[^>]+>/g, "");
};
