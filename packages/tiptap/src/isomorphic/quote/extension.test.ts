import type { JSONContent } from "@tiptap/core";
import { generateText } from "@tiptap/core";
import { generateHTML, generateJSON } from "@tiptap/html/server";
import { describe, expect, it } from "vitest";
import { REI_CLIPBOARD_ORIGIN_MARKER } from "#isomorphic/clipboardOrigin.ts";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { quoteClipboardAttributes, quoteNode } from "./attrs";
import { makeCallQuoteNode } from "./call";

const extensions = getBaseExtensions({ type: "comments" });

const anchor = { exact: "Ship it", prefix: "", suffix: " on Friday", start: 0 };

const quotedDocument: JSONContent = {
  type: "doc",
  content: [
    quoteNode({
      source: { kind: "reply", id: "reply-1" },
      anchor,
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", marks: [{ type: "bold" }], text: "Ship it" },
            { type: "text", text: " with " },
            {
              type: "mention",
              attrs: {
                id: "member-1",
                text: "Ada",
                itemType: "person",
                emoji: null,
                contextLabel: null,
              },
            },
          ],
        },
        { type: "paragraph", content: [{ type: "text", text: "Second line" }] },
      ],
    }),
    { type: "paragraph", content: [{ type: "text", text: "Agreed." }] },
  ],
};

describe("Quote node", () => {
  it("renders a quote block with its source link and body", () => {
    const html = generateHTML(quotedDocument, extensions);

    expect(html).not.toMatch(/>,|,</);
    expect(html).toContain("data-quote=");
    expect(html).toContain('href="#reply-reply-1"');
    expect(html).toContain('class="rei-quote-body"');
    expect(html).toContain("<strong>Ship it</strong>");
  });

  it("renders the rail, the header, the body and the source footer in order", () => {
    const html = generateHTML(quotedDocument, extensions);
    const order = [
      'class="rei-quote-rail"',
      'class="rei-quote-column"',
      'class="rei-quote-meta"',
      'class="rei-quote-label">Quoted</span>',
      'class="rei-quote-body"',
      '<a class="rei-quote-source" href="#reply-reply-1" aria-label="Open this reply in the thread">',
      'class="rei-quote-avatar"',
      'class="rei-quote-author"',
      'class="rei-quote-chevron"',
    ].map((marker) => html.indexOf(marker));

    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((left, right) => left - right));
  });

  it("links a quoted post to its conversation permalink", () => {
    const html = generateHTML(
      {
        type: "doc",
        content: [
          quoteNode({
            source: { kind: "post", id: "post-1" },
            anchor,
            content: [{ type: "paragraph", content: [{ type: "text", text: "Ship it" }] }],
          }),
        ],
      },
      extensions,
    );

    expect(html).toContain('href="#conversation-post-1"');
  });

  it("links a quoted video moment to its player search and captions the time", () => {
    const videoDocument: JSONContent = {
      type: "doc",
      content: [
        quoteNode({
          source: { kind: "video", id: "upload-1", timeMs: 42_000, label: "Demo" },
          anchor,
          content: [{ type: "paragraph", content: [{ type: "text", text: "Ship it" }] }],
        }),
      ],
    };
    const html = generateHTML(videoDocument, extensions);

    expect(html).toContain('href="?video=upload-1&amp;t=42"');
    expect(html).toContain('aria-label="Play this moment"');
    expect(generateJSON(html, extensions)).toEqual(videoDocument);
    expect(generateText(videoDocument, extensions)).toBe(
      "> Quoting the video at 0:42:\n> Ship it\n",
    );
  });

  it("renders a call quote without a source link and round-trips it", () => {
    const callDocument: JSONContent = {
      type: "doc",
      content: [
        makeCallQuoteNode({
          source: {
            kind: "call",
            id: "call-1",
            postId: "post-1",
            fromSeq: 4,
            toSeq: 4,
            startMs: 872_000,
            spokenAt: 1_790_000_872_000,
          },
          turns: [{ name: "Ada Lovelace", text: "No launch before the audit." }],
        }),
      ],
    };
    const html = generateHTML(callDocument, extensions);

    expect(html).not.toContain("href=");
    expect(html).not.toContain("rei-quote-chevron");
    expect(generateJSON(html, extensions)).toEqual(callDocument);
    expect(generateText(callDocument, extensions)).toBe(
      "> Quoting the call at 14:32:\n> Ada Lovelace: No launch before the audit.\n",
    );
  });

  it("renders malformed attrs without a source link", () => {
    const html = generateHTML(
      {
        type: "doc",
        content: [
          {
            type: "quote",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Orphan" }] }],
          },
        ],
      },
      extensions,
    );

    expect(html).toContain("data-quote=");
    expect(html).not.toContain("href=");
    expect(html).not.toContain("rei-quote-chevron");
    expect(html).toContain('class="rei-quote-source"');
    expect(html).toContain("Orphan");
  });

  it("round-trips attrs and nested content through HTML", () => {
    const parsed = generateJSON(generateHTML(quotedDocument, extensions), extensions);

    expect(parsed).toEqual(quotedDocument);
  });

  it("renders quotes inside post bodies", () => {
    const html = generateHTML(quotedDocument, getBaseExtensions({ type: "posts" }));

    expect(html).toContain('class="rei-quote-body"');
    expect(generateJSON(html, getBaseExtensions({ type: "posts" }))).toEqual(quotedDocument);
  });

  it("parses a quote shell without a body element from its own children", () => {
    expect(generateJSON('<blockquote data-quote=""><p>x</p></blockquote>', extensions)).toEqual({
      type: "doc",
      content: [
        {
          type: "quote",
          attrs: { source: null, anchor: null },
          content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }],
        },
      ],
    });
  });

  it("parses a stamped clipboard root as a quote of its source", () => {
    const attributes = Object.entries(
      quoteClipboardAttributes({ source: { kind: "reply", id: "reply-1" }, anchor }),
    )
      .map(([name, value]) => `${name}="${value.replaceAll('"', "&quot;")}"`)
      .join(" ");
    const html = `<div ${REI_CLIPBOARD_ORIGIN_MARKER} ${attributes}><p><strong>Ship it</strong> with <span data-type="mention" data-id="member-1" data-text="Ada" data-mention-type="person">@Ada</span></p><p>Second line</p></div>`;

    expect(generateJSON(html, extensions)).toEqual({
      type: "doc",
      content: [quotedDocument.content?.[0]],
    });
  });

  it("unwraps a clipboard root whose quote attrs do not decode", () => {
    const html = `<div ${REI_CLIPBOARD_ORIGIN_MARKER} data-quote-source="{&quot;kind&quot;:&quot;decision&quot;,&quot;id&quot;:&quot;x&quot;}"><p>Ship it</p></div>`;

    expect(generateJSON(html, extensions)).toEqual({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Ship it" }] }],
    });
  });

  it("renders plain text as quoted lines", () => {
    expect(generateText(quotedDocument, extensions)).toBe(
      "> Quoting a reply:\n> Ship it with @Ada\n> Second line\n\n\nAgreed.",
    );
  });
});
