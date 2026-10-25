import type { JSONContent } from "@tiptap/core";
import type { RenderableJSONContent } from "./types";

const anchor = { exact: "Quoted source", prefix: "", suffix: "", start: 0 };
const reference = {
  provider: "web",
  identifier: "https://example.com/guide",
  url: "https://example.com/guide",
  title: "Example guide",
};
const paragraph = (text: string): RenderableJSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

export const postContent: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "customEmoji", attrs: { id: "emoji-1", name: "party" } },
        { type: "text", text: " " },
        { type: "externalReference", attrs: reference },
        { type: "text", text: " " },
        { type: "videoMoment", attrs: { assetId: "video-1", timeMs: 42_000, label: "Demo" } },
      ],
    },
    { type: "referenceBlock", attrs: reference },
    {
      type: "quote",
      attrs: { source: { kind: "reply", id: "reply-1" }, anchor },
      content: [paragraph("Quoted source")],
    },
    {
      type: "video",
      attrs: {
        id: "video-1",
        title: "Demo video",
        size: 1024,
        type: "video/mp4",
        durationMs: 42_000,
        aspectRatio: "16:9",
      },
    },
    { type: "videoPlaceholder", attrs: { title: "Uploading video" } },
    {
      type: "voiceMemo",
      attrs: {
        id: "memo-1",
        durationMs: 102_000,
        peaks: [0, 0.5, 1],
        mimeType: "audio/webm",
        size: 2048,
      },
    },
    { type: "mediaPlaceholder", attrs: { url: "https://example.com/media" } },
  ],
};

export const decisionContent: JSONContent = {
  type: "doc",
  content: [
    {
      type: "details",
      content: [
        { type: "detailsSummary", content: [{ type: "text", text: "Decision summary" }] },
        { type: "detailsContent", content: [paragraph("Decision details")] },
      ],
    },
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "Cited text",
          marks: [
            {
              type: "provenance",
              attrs: { sources: [{ kind: "post", ref: "post-1", quote: "Cited text" }] },
            },
          ],
        },
      ],
    },
  ],
};

const tableCell = (
  type: "tableHeader" | "tableCell",
  text: string,
  attrs: Record<string, unknown> = {},
): RenderableJSONContent => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null, ...attrs },
  content: [paragraph(text)],
});

export const tableNode: RenderableJSONContent = {
  type: "table",
  content: [
    {
      type: "tableRow",
      content: [
        tableCell("tableHeader", "Project", { colwidth: [180] }),
        tableCell("tableHeader", "Owner"),
        tableCell("tableHeader", "Status", { align: "center" }),
      ],
    },
    {
      type: "tableRow",
      content: [
        tableCell("tableCell", "Launch", { rowspan: 2 }),
        tableCell("tableCell", "Bruno"),
        tableCell("tableCell", "Done", { align: "center" }),
      ],
    },
    {
      type: "tableRow",
      content: [tableCell("tableCell", "Ana and Sam", { colspan: 2 })],
    },
  ],
};

export const pollAttrs = {
  id: "poll_1",
  question: "Where should we meet?",
  options: [
    { id: "option_dublin", label: "Dublin" },
    { id: "option_lisbon", label: "Lisbon" },
  ],
  allowMultiple: false,
  closesAt: null,
  published: true,
};

export const callSource = {
  kind: "call",
  id: "call_1",
  postId: "post_1",
  fromSeq: 3,
  toSeq: 4,
  startMs: 83_000,
  spokenAt: null,
};

export const callMessageSource = {
  kind: "callMessage",
  id: "message_1",
  callId: "call_1",
  postId: "post_1",
  teamSlug: "design",
  authorName: "Ana",
  sentAt: 1_700_000_000_000,
};

export const embedContent: JSONContent = {
  type: "doc",
  content: [
    tableNode,
    { type: "poll", attrs: pollAttrs },
    {
      type: "quote",
      attrs: { source: callSource, anchor: { ...anchor, exact: "Ship it Friday" } },
      content: [paragraph("Ship it Friday")],
    },
    {
      type: "quote",
      attrs: { source: callMessageSource, anchor: { ...anchor, exact: "Agreed" } },
      content: [paragraph("Agreed")],
    },
  ],
};

export const agentReplyContent: JSONContent = {
  type: "doc",
  content: [paragraph("On it"), { type: "agentBlock", attrs: { kind: "chat", id: "chat_1" } }],
};
