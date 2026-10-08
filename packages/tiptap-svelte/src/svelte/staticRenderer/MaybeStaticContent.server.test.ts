import type { JSONContent } from "@tiptap/core";
import type { CustomEmojiAdapter, CustomEmojiRecord } from "#svelte/nodes/customEmoji/adapter.ts";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import MaybeStaticContent from "./MaybeStaticContent.svelte";

const RICH_CONTENT_INTERACTIVE_KEY = Symbol.for("@reintersect/tiptap/rich-content-interactive");
const CUSTOM_EMOJI_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/custom-emoji-adapter");
const SHARED_MEMO_KEY = "post-1";

const paragraph = (text: string): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const EMOJI_CONTENT: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Shipped " },
        { type: "customEmoji", attrs: { id: "emoji-1", name: "shipit" } },
      ],
    },
  ],
};

const emojiRecord = (src: string): CustomEmojiRecord => ({
  id: "emoji-1",
  name: "shipit",
  aliases: [],
  teamId: null,
  src,
  srcset: undefined,
  animated: false,
  colourMap: null,
  meaning: null,
  caption: null,
  addedByMemberId: null,
  createdAt: 0,
  deletedAt: null,
});

const emojiAdapter = (src: string): CustomEmojiAdapter => {
  const record = emojiRecord(src);

  return {
    loading: false,
    all: [record],
    offered: [record],
    byId: (id) => (id === record.id ? record : undefined),
    byName: (name) => (name === record.name ? record : undefined),
    sourceOf: () => ({ kind: "workspace", name: "Acme" }),
    manageHref: () => undefined,
    imageResolver: () => src,
  };
};

const renderBody = (content: JSONContent, context: Map<unknown, unknown>) =>
  render(MaybeStaticContent, {
    props: { content, type: "posts", config: {}, memoKey: SHARED_MEMO_KEY },
    context,
  }).body;

const staticContext = () => new Map([[RICH_CONTENT_INTERACTIVE_KEY, { current: false }]]);

describe("MaybeStaticContent on the server", () => {
  it.each([false, true])("keeps link titles optional with interactive nodes: %s", (withEmoji) => {
    const content = (title: string | null): JSONContent => ({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Release notes",
              marks: [{ type: "link", attrs: { href: "https://example.com/releases", title } }],
            },
            ...(withEmoji
              ? [{ type: "customEmoji", attrs: { id: "emoji-1", name: "shipit" } }]
              : []),
          ],
        },
      ],
    });

    const untitled = renderBody(content(null), staticContext());
    const titled = renderBody(content('Release "notes" & fixes'), staticContext());

    expect(untitled).toMatch(
      /<a[^>]*href="https:\/\/example.com\/releases"[^>]*>Release notes<\/a>/,
    );
    expect(untitled).not.toMatch(/<a[^>]*title=/);
    expect(titled).toContain('title="Release &quot;notes&quot; &amp; fixes"');
  });

  it("renders each request's content even when requests share a memo key", () => {
    const first = renderBody(paragraph("First viewer's reply"), staticContext());
    const second = renderBody(paragraph("Second viewer's reply"), staticContext());

    expect(first).toContain("First viewer");
    expect(second).toContain("Second viewer");
    expect(second).not.toContain("First viewer");
  });

  it("renders each request with its own adapters", () => {
    const withAdapter = (src: string) =>
      renderBody(
        EMOJI_CONTENT,
        new Map<unknown, unknown>([
          [RICH_CONTENT_INTERACTIVE_KEY, { current: false }],
          [CUSTOM_EMOJI_ADAPTER_KEY, emojiAdapter(src)],
        ]),
      );

    const first = withAdapter("https://first.example/shipit.png");
    const second = withAdapter("https://second.example/shipit.png");

    expect(first).toContain("https://first.example/shipit.png");
    expect(second).toContain("https://second.example/shipit.png");
    expect(second).not.toContain("https://first.example/shipit.png");
  });

  it("renders standard emoji characters without a browser", () => {
    const body = renderBody(
      {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "emoji", attrs: { name: "tada" } }] }],
      },
      staticContext(),
    );

    expect(body).toContain("🎉");
    expect(body).not.toContain("<img");
  });
});
