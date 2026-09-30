// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { makeCallQuoteNode, quoteNode } from "@reintersect/tiptap/isomorphic";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuoteComposerState } from "./quoteComposer.svelte";
import { handOverCallQuote, handOverQuoteNode } from "./quoteHandoff";
import { ThreadComposerState } from "./threadComposerState.svelte";

const ROOT_ID = "root-reply";

const quote = (text: string): JSONContent => ({
  type: "quote",
  attrs: { source: { kind: "post", id: "post-1" }, anchor: null },
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const CALL_QUOTE = {
  source: {
    kind: "call" as const,
    id: "call-1",
    postId: "post-1",
    fromSeq: 4,
    toSeq: 4,
    startMs: 52_000,
    spokenAt: 1_790_000_052_000,
  },
  turns: [{ name: "Ada Lovelace", text: "let's say Thursday" }] as const,
};

const CHAT_SOURCE = {
  kind: "callMessage" as const,
  id: "chat-1",
  callId: "call-1",
  postId: "post-1",
  teamSlug: "product",
  authorName: "Grace Hopper",
  sentAt: 1_790_000_052_000,
};

const registrations: Array<() => void> = [];

const registered = (unregister: () => void) => {
  registrations.push(unregister);
  return unregister;
};

afterEach(() => {
  registrations.splice(0).forEach((unregister) => {
    unregister();
  });
  sessionStorage.clear();
});

describe("QuoteComposerState", () => {
  it("targets the post and inserts the quote followed by an empty paragraph", () => {
    const threadComposer = new ThreadComposerState();
    const replyToPost = vi.spyOn(threadComposer, "replyToPost");
    const state = new QuoteComposerState(threadComposer);
    const insert = vi.fn();
    registered(state.registerTopLevel(insert));

    state.insertQuote({ kind: "post" }, quote("Ship it"));

    expect(replyToPost).toHaveBeenCalledWith({ focus: false });
    expect(insert).toHaveBeenCalledWith([quote("Ship it"), { type: "paragraph" }]);
  });

  it("opens the thread target before inserting a thread quote", () => {
    const threadComposer = new ThreadComposerState();
    const open = vi.spyOn(threadComposer, "open");
    const state = new QuoteComposerState(threadComposer);
    const insert = vi.fn();
    registered(state.registerTopLevel(insert));

    state.insertQuote({ kind: "thread", rootReplyId: ROOT_ID }, quote("Ship it"));

    expect(open).toHaveBeenCalledWith(ROOT_ID);
    expect(insert).toHaveBeenCalledWith([quote("Ship it"), { type: "paragraph" }]);
  });

  it("drops the quote when no composer is registered", () => {
    const state = new QuoteComposerState(new ThreadComposerState());

    expect(() => state.insertQuote({ kind: "post" }, quote("Ship it"))).not.toThrow();
  });

  it("stops inserting after the composer unregisters", () => {
    const state = new QuoteComposerState(new ThreadComposerState());
    const insert = vi.fn();
    const unregister = registered(state.registerTopLevel(insert));
    unregister();

    state.insertQuote({ kind: "post" }, quote("Ship it"));

    expect(insert).not.toHaveBeenCalled();
  });

  it("inserts a quote handed over from the recap once the composer registers", async () => {
    handOverCallQuote({ postId: "post-1", draft: CALL_QUOTE });

    const threadComposer = new ThreadComposerState();
    const replyToPost = vi.spyOn(threadComposer, "replyToPost");
    const state = new QuoteComposerState(threadComposer, () => "post-1");
    const insert = vi.fn();
    registered(state.registerTopLevel(insert));
    await Promise.resolve();

    expect(replyToPost).toHaveBeenCalledWith({ focus: false });
    expect(insert).toHaveBeenCalledWith([makeCallQuoteNode(CALL_QUOTE), { type: "paragraph" }]);
    expect(sessionStorage.length).toBe(0);
  });

  it("leaves a quote handed to another conversation where it is", async () => {
    handOverCallQuote({ postId: "post-2", draft: CALL_QUOTE });

    const state = new QuoteComposerState(new ThreadComposerState(), () => "post-1");
    const insert = vi.fn();
    registered(state.registerTopLevel(insert));
    await Promise.resolve();

    expect(insert).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(1);
  });

  it("inserts a quote handed over while the composer is already open", async () => {
    const state = new QuoteComposerState(new ThreadComposerState(), () => "post-1");
    const insert = vi.fn();
    const unregister = registered(state.registerTopLevel(insert));
    const node = quoteNode({
      source: CHAT_SOURCE,
      anchor: { exact: "Friday", prefix: "ship on ", suffix: "", start: 8 },
      content: [{ type: "paragraph", content: [{ type: "text", text: "Friday" }] }],
    });

    handOverQuoteNode({ postId: "post-2", node });
    await Promise.resolve();
    expect(insert).not.toHaveBeenCalled();

    handOverQuoteNode({ postId: "post-1", node });
    await Promise.resolve();
    expect(insert).toHaveBeenCalledWith([node, { type: "paragraph" }]);

    unregister();
    handOverQuoteNode({ postId: "post-1", node });
    await Promise.resolve();
    expect(insert).toHaveBeenCalledOnce();
  });
});
