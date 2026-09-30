import Brain from "@lucide/svelte/icons/brain";
import Gavel from "@lucide/svelte/icons/gavel";
import MessageCircle from "@lucide/svelte/icons/message-circle";
import Phone from "@lucide/svelte/icons/phone";
import { describe, expect, it, vi } from "vitest";
import {
  callRecapMessageHref,
  callRecapSegmentHref,
  callRecapTranscriptHref,
  callSourceLabel,
  isCallSource,
  memorySourceIcon,
  withRecapSegment,
} from "./callSource";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

const RECAP = "/circles/product/conversation/post-1/call/call-1/summary";

describe("isCallSource", () => {
  it("trusts the recorded source kind", () => {
    expect(isCallSource({ sourceKind: "call", permalink: null })).toBe(true);
    expect(isCallSource({ sourceKind: "post", permalink: `https://app.test${RECAP}` })).toBe(false);
  });

  it("recognises a recap link when the kind is unknown", () => {
    expect(
      isCallSource({ sourceKind: null, permalink: `https://app.test${RECAP}?segment=3` }),
    ).toBe(true);
    expect(isCallSource({ sourceKind: undefined, permalink: "/circles/product" })).toBe(false);
    expect(isCallSource({ sourceKind: null, permalink: null })).toBe(false);
  });
});

describe("callRecapSegmentHref", () => {
  it("opens the recap at the cited segment", () => {
    expect(
      callRecapSegmentHref({
        teamSlug: "product",
        postId: "post-1",
        callId: "call-1",
        seq: 14,
        source: "citation",
      }),
    ).toBe(`${RECAP}?source=citation&segment=14`);
  });

  it("opens the summary when nothing is cited", () => {
    expect(
      callRecapSegmentHref({
        teamSlug: "product",
        postId: "post-1",
        callId: "call-1",
        seq: null,
        source: null,
      }),
    ).toBe(RECAP);
  });
});

describe("callRecapMessageHref", () => {
  it("opens the recap chat at the message", () => {
    expect(
      callRecapMessageHref({
        teamSlug: "product",
        postId: "post-1",
        callId: "call-1",
        messageId: "chat-3",
        source: "search",
      }),
    ).toBe(`${RECAP}?source=search&pane=chat&message=chat-3`);
  });
});

describe("callRecapTranscriptHref", () => {
  it("opens the recap transcript at the segment", () => {
    expect(
      callRecapTranscriptHref({
        teamSlug: "product",
        postId: "post-1",
        callId: "call-1",
        seq: 12,
        source: "search",
      }),
    ).toBe(`${RECAP}?source=search&segment=12&pane=transcript`);
  });
});

describe("withRecapSegment", () => {
  it("replaces the segment and the source of a relative link", () => {
    expect(withRecapSegment({ href: `${RECAP}?seg=2&source=card`, seq: 9, source: "search" })).toBe(
      `${RECAP}?source=search&segment=9`,
    );
  });

  it("keeps an absolute link absolute", () => {
    expect(
      withRecapSegment({ href: `https://app.test${RECAP}?segment=2`, seq: null, source: null }),
    ).toBe(`https://app.test${RECAP}`);
  });
});

describe("callSourceLabel", () => {
  it("names the call, then its conversation, with the moment", () => {
    expect(
      callSourceLabel({ title: "Weekly sync", conversationTitle: "Launch", offsetMs: 83_400 }),
    ).toBe("Call · Weekly sync · 1:23");
    expect(callSourceLabel({ title: null, conversationTitle: "Launch", offsetMs: null })).toBe(
      "Call · Launch",
    );
    expect(callSourceLabel({ title: null, conversationTitle: null, offsetMs: 0 })).toBe(
      "Call · Conversation · 0:00",
    );
  });
});

describe("memorySourceIcon", () => {
  it("picks a glyph per source", () => {
    expect(memorySourceIcon("call")).toBe(Phone);
    expect(memorySourceIcon("decision")).toBe(Gavel);
    expect(memorySourceIcon("post")).toBe(MessageCircle);
    expect(memorySourceIcon("reply")).toBe(MessageCircle);
    expect(memorySourceIcon("conversation")).toBe(MessageCircle);
    expect(memorySourceIcon("connector")).toBe(Brain);
    expect(memorySourceIcon("other")).toBe(Brain);
    expect(memorySourceIcon(null)).toBe(Brain);
  });
});
