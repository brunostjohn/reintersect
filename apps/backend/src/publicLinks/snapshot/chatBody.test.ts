import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { HashSet } from "effect";
import { describe, expect, it } from "vitest";
import {
  agentBlocks,
  bodyExcerpt,
  hasBody,
  isGifBody,
  publicChatBody,
  questionOnly,
  uploadIds,
  withoutDeadQuotes,
} from "./chatBody";

const text = (value: string): JSONContent => ({ type: "text", text: value });

const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });

const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

const NO_VIDEOS = { videoIds: HashSet.empty<string>() };

const replyQuote = (id: string, excerpt: string): JSONContent => ({
  type: "quote",
  attrs: {
    source: { kind: "reply", id },
    anchor: { exact: excerpt, prefix: "", suffix: "", start: 0 },
  },
  content: [paragraph(text(excerpt))],
});

const POLL = {
  type: "poll",
  attrs: {
    id: "poll_1",
    question: "Ship on Thursday?",
    options: [
      { id: "yes", label: "Yes" },
      { id: "no", label: "No" },
    ],
    allowMultiple: false,
    closesAt: null,
    published: true,
  },
};

const MOMENT = {
  type: "videoMoment",
  attrs: { assetId: "file_video", timeMs: 12_000, label: "0:12" },
};

describe("publicChatBody", () => {
  it("drops uploads, agent blocks and upload placeholders, and keeps an external image", () => {
    const body = publicChatBody(
      doc(
        paragraph(text("See the trace")),
        { type: "image", attrs: { id: "file_image", src: "file_image" } },
        { type: "file", attrs: { id: "file_pdf" } },
        { type: "video", attrs: { id: "file_video" } },
        { type: "imagePlaceholder", attrs: { id: "pending" } },
        { type: "agentBlock", attrs: { kind: "run", id: "run_1" } },
        { type: "image", attrs: { src: "https://media.example.com/party.gif" } },
      ),
      NO_VIDEOS,
    );

    expect(body).toStrictEqual(
      doc(paragraph(text("See the trace")), {
        type: "image",
        attrs: { src: "https://media.example.com/party.gif" },
      }),
    );
    expect(JSON.stringify(body)).not.toContain("run_1");
  });

  it("turns a poll into its question and options, with no vote data", () => {
    expect(publicChatBody(doc(POLL), NO_VIDEOS)).toStrictEqual(
      doc(paragraph(text("Ship on Thursday?")), {
        type: "bulletList",
        content: [
          { type: "listItem", content: [paragraph(text("Yes"))] },
          { type: "listItem", content: [paragraph(text("No"))] },
        ],
      }),
    );
  });

  it("keeps a video moment only when its video is on the page", () => {
    const content = doc(paragraph(text("Watch "), MOMENT));
    const shown = publicChatBody(content, { videoIds: HashSet.make("file_video") });
    const hidden = publicChatBody(content, NO_VIDEOS);

    expect(JSON.stringify(shown)).toContain("videoMoment");
    expect(JSON.stringify(hidden)).not.toContain("videoMoment");
    expect(JSON.stringify(hidden)).not.toContain("file_video");
  });

  it("swaps a voice memo for a stand-in and never shares its audio or transcript", () => {
    const content = doc(paragraph(text("Listen")), {
      type: "voiceMemo",
      attrs: {
        id: "file_memo",
        durationMs: 42_000,
        peaks: [0.5],
        mimeType: "audio/webm",
        size: 2048,
      },
    });
    const body = publicChatBody(content, NO_VIDEOS);

    expect(body).toStrictEqual(
      doc(paragraph(text("Listen")), paragraph(text(m.public_links_viewer_stand_in_voice_memo()))),
    );
    expect(JSON.stringify(body)).not.toContain("file_memo");
    expect(uploadIds(content)).toStrictEqual([]);
  });

  it("answers an empty document when nothing is left", () => {
    expect(
      publicChatBody({ type: "agentBlock", attrs: { kind: "chat", id: "chat_1" } }, NO_VIDEOS),
    ).toStrictEqual({ type: "doc", content: [] });
  });
});

describe("chat body facts", () => {
  it("lists uploaded files in content order, once each", () => {
    expect(
      uploadIds(
        doc(
          { type: "file", attrs: { id: "b" } },
          paragraph({ type: "image", attrs: { id: "a" } }),
          { type: "file", attrs: { id: "b" } },
          { type: "image", attrs: { src: "https://media.example.com/x.gif" } },
        ),
      ),
    ).toStrictEqual(["b", "a"]);
  });

  it("reads agent blocks and skips malformed ones", () => {
    expect(
      agentBlocks(
        doc(
          { type: "agentBlock", attrs: { kind: "run", id: "run_1" } },
          { type: "agentBlock", attrs: { kind: "unknown", id: "x" } },
          { type: "agentBlock", attrs: { kind: "decision", id: "decision_run_1" } },
        ),
      ),
    ).toStrictEqual([
      { kind: "run", id: "run_1" },
      { kind: "decision", id: "decision_run_1" },
    ]);
  });

  it("knows a GIF message from text or an uploaded image", () => {
    const gif = { type: "image", attrs: { src: "https://media.example.com/party.gif" } };

    expect(isGifBody(doc(gif))).toBe(true);
    expect(isGifBody(doc(paragraph(), gif))).toBe(true);
    expect(isGifBody(doc(paragraph(text("lol")), gif))).toBe(false);
    expect(isGifBody(doc({ type: "image", attrs: { id: "file_image" } }))).toBe(false);
  });

  it("knows a post with a body from an empty one", () => {
    expect(hasBody(doc())).toBe(false);
    expect(hasBody(doc(paragraph()))).toBe(false);
    expect(hasBody(doc(paragraph(text("Kick-off notes"))))).toBe(true);
    expect(hasBody(doc({ type: "file", attrs: { id: "file_pdf" } }))).toBe(true);
  });

  it("writes an excerpt from the message's own words, never the text it quotes", () => {
    const body = doc(
      { type: "blockquote", content: [paragraph(text("A quote from somewhere else"))] },
      { type: "quote", content: [paragraph(text("Friday works"))] },
      paragraph(text("Agreed, shipping Friday.")),
    );

    expect(bodyExcerpt(body, 140)).toBe("Agreed, shipping Friday.");
    expect(bodyExcerpt(body, 6)).toBe("Agreed");
  });
});

describe("open questions and dead quotes", () => {
  it("keeps only the question a message asks, never the rest of it or what it quotes", () => {
    const body = doc(
      replyQuote("message_1", "Is legal fine with Thursday?"),
      paragraph(text("Who tells support? The salary bands are in the sheet. And who owns copy?")),
    );

    expect(questionOnly(body, 280)).toBe("Who tells support? And who owns copy?");
    expect(questionOnly(body, 9)).toBe("Who tells");
  });

  it("answers nothing for a message that asks no question", () => {
    expect(questionOnly(doc(paragraph(text("The salary bands are in the sheet."))), 280)).toBe("");
  });

  it("swaps a quote of a message that is not shared for a stand-in, at any depth", () => {
    const body = {
      type: "doc",
      content: [
        replyQuote("kept", "Thursday works"),
        {
          type: "bulletList",
          content: [{ type: "listItem", content: [replyQuote("gone", "Ask legal")] }],
        },
      ],
    };

    const cleaned = withoutDeadQuotes(body, HashSet.make("kept"));

    expect(cleaned).toMatchObject({
      content: [
        { type: "quote", attrs: { source: { id: "kept" } } },
        { type: "bulletList", content: [{ content: [{ type: "blockquote" }] }] },
      ],
    });
    expect(JSON.stringify(cleaned)).not.toContain("Ask legal");
  });
});
