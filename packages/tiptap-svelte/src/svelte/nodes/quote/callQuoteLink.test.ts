import { describe, expect, it } from "vitest";
import { callQuoteRecapHref } from "./callQuoteLink";

const source = {
  kind: "call",
  id: "call-1",
  postId: "post-stale",
  fromSeq: 12,
  toSeq: 14,
  startMs: 872_000,
  spokenAt: 1_790_000_872_000,
} as const;

describe("callQuoteRecapHref", () => {
  it("opens the recap transcript at the quoted turn, from the call row", () => {
    expect(
      callQuoteRecapHref({ id: "call-1", postId: "post-1", team: { slug: "eng" } }, source),
    ).toBe("/circles/eng/conversation/post-1/call/call-1/summary?source=citation&segment=12");
  });

  it("links a quote whose clock time is unknown the same way", () => {
    expect(
      callQuoteRecapHref(
        { id: "call-1", postId: "post-1", team: { slug: "eng" } },
        { ...source, spokenAt: null },
      ),
    ).toBe("/circles/eng/conversation/post-1/call/call-1/summary?source=citation&segment=12");
  });

  it("gives no link until the call row and its circle are known", () => {
    expect(callQuoteRecapHref(undefined, source)).toBeUndefined();
    expect(
      callQuoteRecapHref({ id: "call-1", postId: "post-1", team: null }, source),
    ).toBeUndefined();
  });
});
