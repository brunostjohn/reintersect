import type { JSONContent } from "@tiptap/core";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import RecapChatBody from "./RecapChatBody.svelte";

const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });

const text = (value: string, marks?: JSONContent["marks"]): JSONContent => ({
  type: "text",
  text: value,
  marks,
});

const renderBody = (content: JSONContent) =>
  render(RecapChatBody, { props: { content } }).body.replaceAll(/<!--[\s\S]*?-->/gu, "");

describe("RecapChatBody on the server", () => {
  it("renders paragraphs with their inline marks", () => {
    const body = renderBody(
      doc(
        paragraph(
          text("Ship "),
          text("Thursday", [{ type: "bold" }, { type: "italic" }]),
          text(" behind "),
          text("importer.v2", [{ type: "code" }]),
        ),
      ),
    );

    expect(body).toContain("<p");
    expect(body).toMatch(/<strong>\s*<em>Thursday<\/em>\s*<\/strong>/u);
    expect(body).toMatch(/<code[^>]*>importer\.v2<\/code>/u);
  });

  it("keeps safe links and drops unsafe hrefs to plain text", () => {
    const body = renderBody(
      doc(
        paragraph(
          text("docs", [{ type: "link", attrs: { href: "https://example.com/docs" } }]),
          text(" and "),
          text("trap", [{ type: "link", attrs: { href: "javascript:alert(1)" } }]),
        ),
      ),
    );

    expect(body).toContain('href="https://example.com/docs"');
    expect(body).toContain('rel="noopener noreferrer nofollow"');
    expect(body).not.toContain("javascript:");
    expect(body).toContain("trap");
  });

  it("writes mentions, emoji and custom emoji without an adapter as text", () => {
    const body = renderBody(
      doc(
        paragraph(
          { type: "mention", attrs: { id: "member-1", itemType: "person", text: "Priya" } },
          text(" "),
          { type: "emoji", attrs: { name: "rocket" } },
          text(" "),
          { type: "customEmoji", attrs: { id: "emoji-1", name: "shipit" } },
        ),
      ),
    );

    expect(body).toContain("@Priya");
    expect(body).toContain("🚀");
    expect(body).toContain(":shipit:");
  });

  it("renders lists, quotes and code blocks", () => {
    const body = renderBody(
      doc(
        {
          type: "orderedList",
          attrs: { start: 3 },
          content: [{ type: "listItem", content: [paragraph(text("Third"))] }],
        },
        { type: "blockquote", content: [paragraph(text("Quoted"))] },
        { type: "codeBlock", content: [text("pnpm test")] },
      ),
    );

    expect(body).toMatch(/<ol[^>]*start="3"/u);
    expect(body).toContain("Third");
    expect(body).toMatch(/<blockquote[^>]*>[\s\S]*Quoted/u);
    expect(body).toMatch(/<pre[^>]*><code>pnpm test<\/code><\/pre>/u);
  });

  it("links a web reference by its title", () => {
    const url = "https://www.example.com/blog/posts/2026/why-references-matter?page=2";
    const body = renderBody(
      doc(
        paragraph({
          type: "externalReference",
          attrs: { provider: "web", identifier: url, url, title: "Why references matter" },
        }),
      ),
    );

    expect(body).toContain(`href="${url}"`);
    expect(body).toContain("Why references matter");
  });
});
