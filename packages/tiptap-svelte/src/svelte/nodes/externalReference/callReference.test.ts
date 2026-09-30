import { describe, expect, it } from "vitest";
import {
  callAnchorOfLink,
  callReferenceHeadline,
  callReferenceHref,
  callReferenceWhen,
} from "./callReference.ts";

const STARTED = Date.UTC(2020, 2, 4, 10);

describe("callReferenceHeadline", () => {
  it("reads the summary headline", () => {
    expect(
      callReferenceHeadline({ status: "ended", summary: { headline: " Ships Thursday " } }),
    ).toBe("Ships Thursday");
  });

  it("uses the live headline only while the call runs", () => {
    expect(callReferenceHeadline({ status: "live", liveHeadline: "Rollout" })).toBe("Rollout");
    expect(callReferenceHeadline({ status: "ended", liveHeadline: "Rollout" })).toBeUndefined();
  });

  it("answers nothing for a summary that does not decode", () => {
    expect(callReferenceHeadline({ status: "ended", summary: { overview: "x" } })).toBeUndefined();
    expect(callReferenceHeadline({ status: "ended", summary: { headline: "  " } })).toBeUndefined();
  });
});

describe("callReferenceWhen", () => {
  it("says live without a date or duration", () => {
    expect(callReferenceWhen({ status: "live", startedAt: STARTED, durationSeconds: 60 })).toEqual({
      live: true,
      date: undefined,
      duration: undefined,
    });
  });

  it("names the start day and the rounded duration of an ended call", () => {
    expect(
      callReferenceWhen({ status: "ended", startedAt: STARTED, durationSeconds: 3900 }),
    ).toEqual({ live: false, date: "Mar 4, 2020", duration: "1h 5m" });
  });

  it("falls back to the scheduled day and drops a missing duration", () => {
    expect(callReferenceWhen({ status: "scheduled", scheduledFor: STARTED })).toEqual({
      live: false,
      date: "Mar 4, 2020",
      duration: undefined,
    });
  });
});

describe("callReferenceHref", () => {
  const call = { callId: "call_1", postId: "post_1", teamSlug: "eng" };

  it("opens the recap of an ended call and the room otherwise", () => {
    expect(callReferenceHref({ ...call, status: "ended" })).toBe(
      "/circles/eng/conversation/post_1/call/call_1/summary",
    );
    expect(callReferenceHref({ ...call, status: "live" })).toBe(
      "/circles/eng/conversation/post_1/call/call_1",
    );
  });

  it("lands an ended call's recap on the anchored moment or message", () => {
    expect(
      callReferenceHref({ ...call, status: "ended", anchor: { kind: "segment", seq: 12 } }),
    ).toBe("/circles/eng/conversation/post_1/call/call_1/summary?segment=12");
    expect(
      callReferenceHref({ ...call, status: "ended", anchor: { kind: "message", messageId: "m1" } }),
    ).toBe("/circles/eng/conversation/post_1/call/call_1/summary?pane=chat&message=m1");
    expect(
      callReferenceHref({ ...call, status: "live", anchor: { kind: "segment", seq: 12 } }),
    ).toBe("/circles/eng/conversation/post_1/call/call_1");
  });
});

describe("callAnchorOfLink", () => {
  it("reads the anchor of a recap link, whole or as a path", () => {
    const path = "/circles/eng/conversation/post_1/call/call_1/summary";

    expect(callAnchorOfLink(`${path}?segment=3`)).toStrictEqual({ kind: "segment", seq: 3 });
    expect(callAnchorOfLink(`https://app.reintersect.com${path}?message=m1`)).toStrictEqual({
      kind: "message",
      messageId: "m1",
    });
    expect(callAnchorOfLink(path)).toBeUndefined();
    expect(callAnchorOfLink(undefined)).toBeUndefined();
  });
});
