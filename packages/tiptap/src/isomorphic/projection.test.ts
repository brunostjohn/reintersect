import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { makeAgentBlockNode } from "#isomorphic/agentBlock/extension.ts";
import { textParagraphNode } from "#isomorphic/contentBuilders.ts";
import { makeReferenceBlockNode } from "#isomorphic/externalReference/referenceBlock.ts";
import { projectDocumentSegments, projectPreviewSegments } from "#isomorphic/projection.ts";

const document: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Ping " },
        { type: "mention", attrs: { itemType: "person", id: "member-1", text: "Fabia" } },
        { type: "text", text: " about " },
        {
          type: "mention",
          attrs: { itemType: "post", id: "post-1", text: "Launch brief", contextLabel: "Circle" },
        },
        { type: "hardBreak" },
        { type: "mention", attrs: { itemType: "person", id: null, text: "Ghost" } },
      ],
    },
    {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "mention",
                  attrs: { itemType: "circle", id: "circle-1", text: "All Hands", emoji: "👩‍💻" },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

describe("projectDocumentSegments", () => {
  it("yields typed mention segments, fallbacks, and traversal text", () => {
    const segments = projectDocumentSegments(document);

    expect(segments).toEqual([
      { type: "text", text: "Ping " },
      {
        type: "mention",
        attrs: {
          itemType: "person",
          id: "member-1",
          text: "Fabia",
          emoji: null,
          contextLabel: null,
        },
      },
      { type: "text", text: " about " },
      {
        type: "mention",
        attrs: {
          itemType: "post",
          id: "post-1",
          text: "Launch brief",
          emoji: null,
          contextLabel: "Circle",
        },
      },
      { type: "text", text: "\n" },
      { type: "text", text: "@Ghost" },
      { type: "text", text: "\n" },
      { type: "text", text: "- " },
      {
        type: "mention",
        attrs: {
          itemType: "circle",
          id: "circle-1",
          text: "All Hands",
          emoji: "👩‍💻",
          contextLabel: null,
        },
      },
      { type: "text", text: "\n" },
      { type: "text", text: "\n" },
    ]);
  });

  it("keeps unknown nodes traversable and drops textless text nodes", () => {
    const segments = projectDocumentSegments({
      type: "customWrapper",
      content: [{ type: "text" }, { type: "text", text: "kept" }],
    });

    expect(segments).toEqual([{ type: "text", text: "kept" }]);
  });

  it("projects standard and custom emoji as text beside their neighbours", () => {
    const segments = projectDocumentSegments({
      type: "paragraph",
      content: [
        { type: "text", text: "Nice " },
        { type: "emoji", attrs: { name: "+1" } },
        { type: "text", text: " " },
        { type: "customEmoji", attrs: { id: "emoji-1", name: "party_parrot" } },
      ],
    });

    expect(segments).toEqual([
      { type: "text", text: "Nice " },
      { type: "text", text: "👍" },
      { type: "text", text: " " },
      { type: "text", text: ":party_parrot:" },
      { type: "text", text: "\n" },
    ]);
  });

  it("falls back to the shortcode for an unknown standard emoji name", () => {
    const segments = projectDocumentSegments({
      type: "paragraph",
      content: [{ type: "emoji", attrs: { name: "not_a_real_emoji" } }],
    });

    expect(segments).toEqual([
      { type: "text", text: ":not_a_real_emoji:" },
      { type: "text", text: "\n" },
    ]);
  });

  it("skips emoji nodes with invalid attrs", () => {
    const segments = projectDocumentSegments({
      type: "paragraph",
      content: [
        { type: "emoji" },
        { type: "emoji", attrs: { name: "" } },
        { type: "customEmoji", attrs: { name: "party_parrot" } },
        { type: "customEmoji", attrs: { id: "emoji-1", name: null } },
      ],
    });

    expect(segments).toEqual([{ type: "text", text: "\n" }]);
  });

  it("gives an emoji-only paragraph written content", () => {
    const segments = projectDocumentSegments({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "emoji", attrs: { name: "thumbsup" } }] }],
    });

    expect(segments).toContainEqual({ type: "text", text: "👍" });
  });

  it("preserves a reference block identity and its trailing newline", () => {
    const url = "https://github.com/acme/repo/pull/123";
    const content = {
      type: "doc",
      content: [
        makeReferenceBlockNode({
          provider: "github",
          identifier: "acme/repo#123",
          url,
          title: null,
        }),
      ],
    };

    expect(projectDocumentSegments(content)).toEqual([
      {
        type: "externalReference",
        attrs: { provider: "github", identifier: "acme/repo#123", url, title: null },
      },
      { type: "text", text: "\n" },
    ]);
    expect(projectPreviewSegments(content)).toEqual([
      {
        type: "text",
        text: `acme/repo#123 (${url})\n`,
        marks: { bold: false, italic: false, strike: false, code: false },
      },
    ]);
  });

  it("preserves a resource identity inside quoted content", () => {
    const attrs = {
      provider: "github",
      identifier: "acme/repo#123",
      url: "https://github.com/acme/repo/pull/123",
      title: null,
    };
    const segments = projectDocumentSegments({
      type: "quote",
      content: [{ type: "paragraph", content: [{ type: "externalReference", attrs }] }],
    });

    expect(segments).toContainEqual({ type: "externalReference", attrs });
    expect(segments).toContainEqual({ type: "text", text: "> " });
  });

  it("projects nothing for an agent block in either projection", () => {
    const content = {
      type: "doc",
      content: [
        textParagraphNode("Starting a run."),
        makeAgentBlockNode({ kind: "run", id: "conversation-1" }),
      ],
    };

    expect(projectDocumentSegments(content)).toEqual([
      { type: "text", text: "Starting a run." },
      { type: "text", text: "\n" },
    ]);
    expect(projectPreviewSegments(content)).toEqual([
      {
        type: "text",
        text: "Starting a run.",
        marks: { bold: false, italic: false, strike: false, code: false },
      },
      {
        type: "text",
        text: "\n",
        marks: { bold: false, italic: false, strike: false, code: false },
      },
    ]);
  });
});

const videoDocument: JSONContent = {
  type: "doc",
  content: [
    {
      type: "video",
      attrs: {
        id: "upload-1",
        title: "Launch walkthrough",
        size: 1,
        type: "video/mp4",
        durationMs: 83_000,
        aspectRatio: "16:9",
      },
    },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "See " },
        { type: "videoMoment", attrs: { assetId: "upload-1", timeMs: 83_000, label: "pricing" } },
        { type: "videoMoment", attrs: { assetId: "", timeMs: -1, label: "broken" } },
      ],
    },
  ],
};

describe("video projection", () => {
  it("writes a moment as its timestamp and label and leaves the video itself out", () => {
    expect(projectDocumentSegments(videoDocument)).toEqual([
      { type: "text", text: "See " },
      { type: "text", text: "▶ 1:23 pricing" },
      { type: "text", text: "\n" },
    ]);
  });

  it("previews a moment as plain text and leaves the video itself out", () => {
    const plain = { bold: false, italic: false, strike: false, code: false };

    expect(projectPreviewSegments(videoDocument)).toEqual([
      { type: "text", text: "See ", marks: plain },
      { type: "text", text: "▶ 1:23 pricing", marks: plain },
      { type: "text", text: "\n", marks: plain },
    ]);
  });
});

describe("link projection", () => {
  it("preserves link destinations and authored text inside quoted content", () => {
    const content = {
      type: "doc",
      content: [
        {
          type: "quote",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Supporting issue",
                  marks: [
                    { type: "link", attrs: { href: "https://linear.app/acme/issue/REI-482" } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    expect(projectDocumentSegments(content)).toContainEqual({
      type: "text",
      text: "> Supporting issue",
      href: "https://linear.app/acme/issue/REI-482",
    });
  });
});

const tableDocument: JSONContent = {
  type: "doc",
  content: [
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            { type: "tableHeader", content: [textParagraphNode("Owner")] },
            { type: "tableHeader", content: [textParagraphNode("Status")] },
          ],
        },
        {
          type: "tableRow",
          content: [
            {
              type: "tableCell",
              content: [
                {
                  type: "paragraph",
                  content: [
                    {
                      type: "mention",
                      attrs: { itemType: "person", id: "member-1", text: "Fabia" },
                    },
                  ],
                },
              ],
            },
            {
              type: "tableCell",
              content: [
                {
                  type: "paragraph",
                  content: [
                    { type: "text", text: "Ship" },
                    { type: "hardBreak" },
                    { type: "text", text: "it" },
                  ],
                },
                textParagraphNode("today"),
              ],
            },
          ],
        },
      ],
    },
  ],
};

const fabia = {
  type: "mention",
  attrs: { itemType: "person", id: "member-1", text: "Fabia", emoji: null, contextLabel: null },
};

describe("table projection", () => {
  it("writes each row as a line with cells joined by pipes and keeps mentions typed", () => {
    expect(projectDocumentSegments(tableDocument)).toEqual([
      { type: "text", text: "Owner" },
      { type: "text", text: " | " },
      { type: "text", text: "Status" },
      { type: "text", text: "\n" },
      fabia,
      { type: "text", text: " | " },
      { type: "text", text: "Ship" },
      { type: "text", text: " " },
      { type: "text", text: "it" },
      { type: "text", text: " " },
      { type: "text", text: "today" },
      { type: "text", text: "\n" },
    ]);
  });

  it("previews rows as lines and bolds the header cells", () => {
    const plain = { bold: false, italic: false, strike: false, code: false };
    const bold = { ...plain, bold: true };

    expect(projectPreviewSegments(tableDocument)).toEqual([
      { type: "text", text: "Owner", marks: bold },
      { type: "text", text: " | ", marks: plain },
      { type: "text", text: "Status", marks: bold },
      { type: "text", text: "\n", marks: plain },
      fabia,
      { type: "text", text: " | ", marks: plain },
      { type: "text", text: "Ship", marks: plain },
      { type: "text", text: " ", marks: plain },
      { type: "text", text: "it", marks: plain },
      { type: "text", text: " ", marks: plain },
      { type: "text", text: "today", marks: plain },
      { type: "text", text: "\n", marks: plain },
    ]);
  });
});
