// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { describe, expect, it, vi } from "vitest";
import { QuoteComposerState } from "./quoteComposer.svelte";
import { ThreadComposerState } from "./threadComposerState.svelte";

const ROOT_ID = "root-reply";

const quote = (text: string): JSONContent => ({
  type: "quote",
  attrs: { source: { kind: "post", id: "post-1" }, anchor: null },
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

describe("QuoteComposerState", () => {
  it("targets the post and inserts the quote followed by an empty paragraph", () => {
    const threadComposer = new ThreadComposerState();
    const replyToPost = vi.spyOn(threadComposer, "replyToPost");
    const state = new QuoteComposerState(threadComposer);
    const insert = vi.fn();
    state.registerTopLevel(insert);

    state.insertQuote({ kind: "post" }, quote("Ship it"));

    expect(replyToPost).toHaveBeenCalledWith({ focus: false });
    expect(insert).toHaveBeenCalledWith([quote("Ship it"), { type: "paragraph" }]);
  });

  it("opens the thread target before inserting a thread quote", () => {
    const threadComposer = new ThreadComposerState();
    const open = vi.spyOn(threadComposer, "open");
    const state = new QuoteComposerState(threadComposer);
    const insert = vi.fn();
    state.registerTopLevel(insert);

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
    const unregister = state.registerTopLevel(insert);
    unregister();

    state.insertQuote({ kind: "post" }, quote("Ship it"));

    expect(insert).not.toHaveBeenCalled();
  });
});
