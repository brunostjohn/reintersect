// @vitest-environment jsdom

import { quoteNode } from "@reintersect/tiptap/isomorphic";
import { Option } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handOverQuoteNode, takeQuoteHandoff } from "./quoteHandoff";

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

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("quote node handoff", () => {
  it("hands a quote over once and tells the open composer", () => {
    const heard = vi.fn();

    window.addEventListener("reintersect:quote-handoff", heard);
    expect(handOverQuoteNode({ postId: "post-1", node: NODE })).toBe(true);
    window.removeEventListener("reintersect:quote-handoff", heard);

    expect(heard).toHaveBeenCalledOnce();
    expect(takeQuoteHandoff("post-1")).toEqual(Option.some(NODE));
    expect(takeQuoteHandoff("post-1")).toEqual(Option.none());
  });

  it("hands a quote only to the conversation it was made for", () => {
    handOverQuoteNode({ postId: "post-1", node: NODE });

    expect(takeQuoteHandoff("post-2")).toEqual(Option.none());
    expect(takeQuoteHandoff("post-1")).toEqual(Option.some(NODE));
  });

  it("ignores a stored value that is not a quote", () => {
    sessionStorage.setItem("reintersect::quoteHandoff::post-1", '{"source":{"kind":"post"}}');

    expect(takeQuoteHandoff("post-1")).toEqual(Option.none());
    expect(sessionStorage.getItem("reintersect::quoteHandoff::post-1")).toBeNull();
  });

  it("does not store a node that is not a quote", () => {
    expect(handOverQuoteNode({ postId: "post-1", node: { type: "paragraph" } })).toBe(false);

    expect(sessionStorage.getItem("reintersect::quoteHandoff::post-1")).toBeNull();
  });

  it("survives storage that throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });

    expect(handOverQuoteNode({ postId: "post-1", node: NODE })).toBe(false);
    expect(takeQuoteHandoff("post-1")).toEqual(Option.none());
  });
});
