import type { JSONContent } from "@tiptap/core";
import { writeFileSync } from "node:fs";
import { getExtensions } from "@reintersect/ui/extensions";
import { generateHTML } from "@tiptap/html/server";
import { NodeHtmlMarkdown } from "node-html-markdown";
import { examplePost, examplePost2 } from "./examplePost";

const generate = (content: JSONContent) =>
  generateHTML(
    content,
    getExtensions("posts", new Map(), {
      editable: false,
      autofocus: false,
      smallerHeadings: true,
      disableDragHandle: true,
      disableDefaultExtensions: false,
    }),
  );

const nhm = new NodeHtmlMarkdown();

const turnPostIntoHtml = () => {
  const post = examplePost;
  const html = generate(post);
  writeFileSync("post.html", html);
  const markdown = nhm.translate(html);
  writeFileSync("post.md", markdown);

  const post2 = examplePost2;
  const html2 = generate(post2);
  writeFileSync("post2.html", html2);
  const markdown2 = nhm.translate(html2);
  writeFileSync("post2.md", markdown2);
};

turnPostIntoHtml();
