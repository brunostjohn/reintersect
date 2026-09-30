import { describe, expect, it } from "vitest";
import { rootSubdomainFor } from "#utils/rootSubdomain";
import {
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

  it("turns an anchor back into recap link parameters", () => {
    expect(callRecapAnchorParams({ kind: "segment", seq: 4 })).toStrictEqual({ segment: 4 });
    expect(callRecapAnchorParams({ kind: "message", messageId: "m1" })).toStrictEqual({
      message: "m1",
    });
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
    expect(callRecapLocation("https://app.reintersect.com/circles/eng/conversation/post_1")).toBe(
      undefined,
    );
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
