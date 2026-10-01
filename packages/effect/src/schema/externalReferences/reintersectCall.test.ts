import { describe, expect, it } from "vitest";
import { rootSubdomainFor } from "#utils/rootSubdomain";
import {
  anchoredCallRecapPath,
  anchoredCallRecapUrl,
  callRecapAnchorParams,
  callRecapLocation,
  callReferenceAnchor,
  canonicalCallReferenceUrl,
  isRecapTokenShape,
  parsePublicRecapUrl,
  readCallRecapAnchor,
} from "./reintersectCall";

const TOKEN = "N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

const SHARE = `https://shared.reintersect.com/call/${TOKEN}`;

const RECAP = "https://app.reintersect.com/circles/eng/conversation/post_1/call/call_1/summary";

describe("readCallRecapAnchor", () => {
  it("reads a segment before a message and ignores anything unreadable", () => {
    expect(readCallRecapAnchor(new URL(`${RECAP}?message=m1&segment=12`))).toStrictEqual({
      kind: "segment",
      seq: 12,
    });
    expect(readCallRecapAnchor(new URL(`${RECAP}?pane=chat&message=m1`))).toStrictEqual({
      kind: "message",
      messageId: "m1",
    });
    expect(readCallRecapAnchor(new URL(`${RECAP}?segment=1.5&message=%20`))).toBeUndefined();
  });

  it("reads a summary item after a segment or a message and ignores a malformed one", () => {
    expect(readCallRecapAnchor(new URL(`${RECAP}?item=item%3A1.2`))).toStrictEqual({
      kind: "summary",
      target: { _tag: "item", topic: 1, item: 2 },
    });
    expect(readCallRecapAnchor(new URL(`${RECAP}?item=next:0&segment=3`))).toStrictEqual({
      kind: "segment",
      seq: 3,
    });
    expect(readCallRecapAnchor(new URL(`${RECAP}?item=lede&message=m1`))).toStrictEqual({
      kind: "message",
      messageId: "m1",
    });
    expect(readCallRecapAnchor(new URL(`${RECAP}?item=item:1.2.3`))).toBeUndefined();
  });

  it("turns an anchor back into recap link parameters", () => {
    expect(callRecapAnchorParams({ kind: "segment", seq: 4 })).toStrictEqual({ segment: 4 });
    expect(callRecapAnchorParams({ kind: "message", messageId: "m1" })).toStrictEqual({
      message: "m1",
    });
    expect(
      callRecapAnchorParams({ kind: "summary", target: { _tag: "nextStep", index: 2 } }),
    ).toStrictEqual({ item: "next:2" });
    expect(callRecapAnchorParams(undefined)).toStrictEqual({});
  });
});

describe("callReferenceAnchor", () => {
  it("reads the anchor of a recap link only", () => {
    expect(callReferenceAnchor(`${RECAP}?segment=3`)).toStrictEqual({ kind: "segment", seq: 3 });
    expect(
      callReferenceAnchor(
        "https://app.reintersect.com/circles/eng/conversation/post_1/call/call_1?segment=3",
      ),
    ).toBeUndefined();
    expect(callReferenceAnchor(RECAP)).toBeUndefined();
  });

  it("drops the query and hash to name the record's canonical page", () => {
    expect(canonicalCallReferenceUrl(`${RECAP}?pane=chat&message=m1#chat`)).toBe(RECAP);
    expect(canonicalCallReferenceUrl("not a url")).toBe("not a url");
  });
});

describe("callRecapLocation", () => {
  it("reads the call a call room or recap link names, and rebuilds it anchored", () => {
    const location = callRecapLocation(`${RECAP}?segment=3`);

    expect(location).toStrictEqual({
      origin: "https://app.reintersect.com",
      callId: "call_1",
      postId: "post_1",
      teamSlug: "eng",
    });
    expect(
      location && anchoredCallRecapUrl({ location, anchor: { kind: "message", messageId: "m1" } }),
    ).toBe(`${RECAP}?pane=chat&message=m1`);
    expect(location && anchoredCallRecapUrl({ location, anchor: undefined })).toBe(RECAP);
    expect(
      location &&
        anchoredCallRecapUrl({
          location,
          anchor: { kind: "summary", target: { _tag: "debriefAnnotation", index: 1 } },
        }),
    ).toBe(`${RECAP}?item=annotation%3A1`);
    expect(callRecapLocation("https://app.reintersect.com/circles/eng/conversation/post_1")).toBe(
      undefined,
    );
  });

  it("preserves an explicit transcript version when anchoring a copied transcript clip", () => {
    const location = callRecapLocation(`${RECAP}?pane=transcript&segment=3&transcriptVersion=0`);

    expect(location?.transcriptVersion).toBe(0);
    expect(
      location && anchoredCallRecapUrl({ location, anchor: { kind: "segment", seq: 9 } }),
    ).toBe(`${RECAP}?pane=transcript&segment=9&transcriptVersion=0`);
  });
});

describe("anchoredCallRecapPath", () => {
  it("builds the recap path a summary target deep-links to, and reads it back", () => {
    const path = anchoredCallRecapPath({
      location: { callId: "call_1", postId: "post_1", teamSlug: "eng" },
      anchor: { kind: "summary", target: { _tag: "item", topic: 0, item: 3 } },
    });

    expect(path).toBe("/circles/eng/conversation/post_1/call/call_1/summary?item=item%3A0.3");
    expect(readCallRecapAnchor(new URL(path, "https://app.reintersect.com"))).toStrictEqual({
      kind: "summary",
      target: { _tag: "item", topic: 0, item: 3 },
    });
  });
});

describe("parsePublicRecapUrl", () => {
  it("reads a production share link and drops any transcript or chat anchor", () => {
    expect(parsePublicRecapUrl(`${SHARE}?segment=7`)).toStrictEqual({ token: TOKEN, url: SHARE });
    expect(parsePublicRecapUrl(`${SHARE}/?message=m1`)).toStrictEqual({ token: TOKEN, url: SHARE });
  });

  it("reads every stage's share host", () => {
    const origin = rootSubdomainFor("shared", "dev");

    expect(parsePublicRecapUrl(`${origin}/call/${TOKEN}`)?.url).toBe(`${origin}/call/${TOKEN}`);
    expect(
      parsePublicRecapUrl(`${rootSubdomainFor("shared", "production")}/call/${TOKEN}`),
    ).toBeDefined();
  });

  it("reads a local share origin only when it is named", () => {
    const local = `http://localhost:5178/call/${TOKEN}`;

    expect(parsePublicRecapUrl(local)).toBeUndefined();
    expect(parsePublicRecapUrl(local, { extraOrigins: ["http://localhost:5178"] })?.token).toBe(
      TOKEN,
    );
  });

  it("refuses other hosts, insecure hosted links, other paths and malformed tokens", () => {
    expect(parsePublicRecapUrl(`https://app.reintersect.com/call/${TOKEN}`)).toBeUndefined();
    expect(parsePublicRecapUrl(`http://shared.reintersect.com/call/${TOKEN}`)).toBeUndefined();
    expect(parsePublicRecapUrl(`https://shared.reintersect.com/rsvp/${TOKEN}`)).toBeUndefined();
    expect(parsePublicRecapUrl("https://shared.reintersect.com/call/short")).toBeUndefined();
    expect(parsePublicRecapUrl(`https://shared.reintersect.com/call/${TOKEN}x`)).toBeUndefined();
  });

  it("knows a recap token by its shape", () => {
    expect(isRecapTokenShape(TOKEN)).toBe(true);
    expect(isRecapTokenShape(`${TOKEN}=`)).toBe(false);
  });
});
