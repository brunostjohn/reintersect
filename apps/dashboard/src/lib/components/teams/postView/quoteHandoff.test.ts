// @vitest-environment jsdom

import type { CallQuoteDraft } from "./quoteHandoff";
import { makeCallQuoteNode, quoteNode } from "@reintersect/tiptap/isomorphic";
import { Option } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handOverCallQuote, handOverQuoteNode, takeQuoteHandoff } from "./quoteHandoff";

const DRAFT: CallQuoteDraft = {
  source: {
    kind: "call",
    id: "call-1",
    postId: "post-1",
    fromSeq: 2,
    toSeq: 3,
    startMs: 21_000,
    spokenAt: 1_790_000_021_000,
  },
  turns: [
    { name: "Sam Okafor", text: "I can add telemetry this week" },
    { name: "Priya Shah", text: "Thursday works" },
  ],
};

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("call quote handoff", () => {
  it("hands a quote to the conversation it was made for, once", () => {
    expect(handOverCallQuote({ postId: "post-1", draft: DRAFT })).toBe(true);

    expect(takeQuoteHandoff("post-2")).toEqual(Option.none());
    expect(takeQuoteHandoff("post-1")).toEqual(Option.some(makeCallQuoteNode(DRAFT)));
    expect(takeQuoteHandoff("post-1")).toEqual(Option.none());
  });

  it("ignores a stored value that is not a call quote", () => {
    sessionStorage.setItem("reintersect::quoteHandoff::post-1", '{"source":{"kind":"post"}}');

    expect(takeQuoteHandoff("post-1")).toEqual(Option.none());
    expect(sessionStorage.getItem("reintersect::quoteHandoff::post-1")).toBeNull();
  });

  it("does not store a quote whose segment span is invalid", () => {
    expect(
      handOverCallQuote({
        postId: "post-1",
        draft: { ...DRAFT, source: { ...DRAFT.source, fromSeq: 5, toSeq: 2 } },
      }),
    ).toBe(false);

    expect(takeQuoteHandoff("post-1")).toEqual(Option.none());
  });

  it("survives storage that throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });

    expect(handOverCallQuote({ postId: "post-1", draft: DRAFT })).toBe(false);
    expect(takeQuoteHandoff("post-1")).toEqual(Option.none());
  });
});

describe("quote node handoff", () => {
  const NODE = quoteNode({
    source: {
      kind: "callMessage",
      id: "chat-1",
      callId: "call-1",
      postId: "post-1",
      teamSlug: "product",
      authorName: "Grace Hopper",
      sentAt: 1_790_000_052_000,
    },
    anchor: { exact: "annual toggle", prefix: "ship the ", suffix: "", start: 9 },
    content: [{ type: "paragraph", content: [{ type: "text", text: "annual toggle" }] }],
  });

  it("hands a chat message quote over once and tells the open composer", () => {
    const heard = vi.fn();

    window.addEventListener("reintersect:quote-handoff", heard);
    expect(handOverQuoteNode({ postId: "post-1", node: NODE })).toBe(true);
    window.removeEventListener("reintersect:quote-handoff", heard);

    expect(heard).toHaveBeenCalledOnce();
    expect(takeQuoteHandoff("post-1")).toEqual(Option.some(NODE));
    expect(takeQuoteHandoff("post-1")).toEqual(Option.none());
  });

  it("keeps the call quote shape working beside it", () => {
    handOverQuoteNode({ postId: "post-1", node: NODE });
    handOverCallQuote({ postId: "post-2", draft: DRAFT });

    expect(takeQuoteHandoff("post-2")).toEqual(Option.some(makeCallQuoteNode(DRAFT)));
    expect(takeQuoteHandoff("post-1")).toEqual(Option.some(NODE));
  });

  it("does not store a node that is not a quote", () => {
    expect(handOverQuoteNode({ postId: "post-1", node: { type: "paragraph" } })).toBe(false);

    expect(sessionStorage.getItem("reintersect::quoteHandoff::post-1")).toBeNull();
  });
});
