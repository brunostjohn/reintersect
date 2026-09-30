import type { CurrentSelectionAnchor } from "$lib/components/textReactions/selectionAnchor.svelte";
import {
  decodeCallClip,
  decodeQuoteAttrs,
  REI_CLIPBOARD_ORIGIN_ATTRIBUTE,
} from "@reintersect/tiptap/isomorphic";
import { Either, Option } from "effect";
import { toast } from "svelte-sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handOverQuoteNode } from "$lib/components/teams/postView/quoteHandoff";
import { callMessageQuoteSource, callMessageTarget } from "./callChatSurface.svelte";

vi.mock("$lib/components/teams/postView/quoteHandoff", () => ({
  handOverQuoteNode: vi.fn(() => true),
}));
vi.mock("svelte-sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("$lib/components/textReactions/quoteFromSelection", () => ({
  buildQuoteFromSelection: ({ source }: { source: unknown }) => ({
    type: "quote",
    attrs: { source },
  }),
}));

const ANNUAL = { exact: "annual toggle", prefix: "ship the ", suffix: " on Friday", start: 9 };

const MESSAGE = { id: "m1", name: "Grace Hopper", createdAt: 1_758_000_000_000 };

const LIVE_CONVERSATION = {
  callId: "call-1",
  postId: "post-1",
  teamId: "team-1",
  teamSlug: "product",
  title: "Pricing review",
};

const CONVERSATION = { ...LIVE_CONVERSATION, onQuoted: vi.fn() };

const SELECTION = { anchor: ANNUAL, text: "annual toggle" } as unknown as CurrentSelectionAnchor;

afterEach(() => {
  vi.clearAllMocks();
});

describe("callMessageTarget", () => {
  it("quotes the message with the source the server checks", () => {
    expect(callMessageQuoteSource(MESSAGE, CONVERSATION)).toEqual({
      kind: "callMessage",
      id: "m1",
      callId: "call-1",
      postId: "post-1",
      teamSlug: "product",
      authorName: "Grace Hopper",
      sentAt: 1_758_000_000_000,
    });
  });

  it("offers no reaction on selected words", () => {
    const target = callMessageTarget(MESSAGE, CONVERSATION);

    expect(target.actions.canReact(SELECTION)).toBe(false);
  });

  it("hands the quote to the conversation and opens it", () => {
    const target = callMessageTarget(MESSAGE, CONVERSATION);

    target.actions.quote?.(SELECTION);

    expect(handOverQuoteNode).toHaveBeenCalledWith({
      postId: "post-1",
      node: { type: "quote", attrs: { source: callMessageQuoteSource(MESSAGE, CONVERSATION) } },
    });
    expect(CONVERSATION.onQuoted).toHaveBeenCalledOnce();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("stays put and says so when the quote cannot be carried over", () => {
    vi.mocked(handOverQuoteNode).mockReturnValueOnce(false);

    const target = callMessageTarget(MESSAGE, CONVERSATION);

    target.actions.quote?.(SELECTION);

    expect(CONVERSATION.onQuoted).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Couldn't carry the quote over. Try again.");
  });

  it("offers no reply when the surface has no conversation to carry the quote to", () => {
    const target = callMessageTarget(MESSAGE, LIVE_CONVERSATION);

    expect(target.actions.quote).toBeUndefined();
    expect(target.copyHtml?.(SELECTION)).toContain("data-quote-source");
  });

  it("copies selected words as a call chat quote that also carries the call clip", () => {
    const html = callMessageTarget(MESSAGE, CONVERSATION).copyHtml?.(SELECTION) ?? "";
    const marked = new DOMParser().parseFromString(html, "text/html").body.firstElementChild;
    const clip = Option.getOrThrow(
      decodeCallClip(marked?.getAttribute("data-rei-call-clip") ?? ""),
    );
    const attrs = Either.getOrThrow(
      decodeQuoteAttrs({
        source: JSON.parse(marked?.getAttribute("data-quote-source") ?? "null"),
        anchor: JSON.parse(marked?.getAttribute("data-quote-anchor") ?? "null"),
      }),
    );

    expect(clip.title).toBe("Pricing review");
    expect(clip.body).toEqual({
      _tag: "chat",
      messageId: "m1",
      authorName: "Grace Hopper",
      sentAt: 1_758_000_000_000,
      anchor: ANNUAL,
    });
    expect(attrs).toStrictEqual({
      source: callMessageQuoteSource(MESSAGE, CONVERSATION),
      anchor: ANNUAL,
    });
    expect(marked?.hasAttribute(REI_CLIPBOARD_ORIGIN_ATTRIBUTE)).toBe(true);
    expect(marked?.textContent).toBe("annual toggle");
  });
});
