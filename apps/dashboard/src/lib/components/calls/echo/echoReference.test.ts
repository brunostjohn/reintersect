import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { DASHBOARD_URL } from "$lib/constants";
import { referenceAttrsForPermalink } from "./echoReference";

const APP = "https://app.reintersect.com";
const RECAP = `${APP}/circles/launch/conversation/post-1/call/call-1/summary`;

describe("referenceAttrsForPermalink", () => {
  it("makes a call reference of a recap permalink", () => {
    expect(referenceAttrsForPermalink(RECAP)).toEqual(
      Option.some({
        provider: "reintersect",
        identifier: "call:call-1",
        url: RECAP,
        title: null,
      }),
    );
  });

  it("makes a call reference of a live call permalink", () => {
    const live = `${APP}/circles/launch/conversation/post-1/call/call-1`;

    expect(Option.map(referenceAttrsForPermalink(live), ({ identifier }) => identifier)).toEqual(
      Option.some("call:call-1"),
    );
  });

  it("makes a conversation reference of a conversation permalink", () => {
    const conversation = `${APP}/circles/launch/conversation/post-12`;

    expect(referenceAttrsForPermalink(conversation)).toEqual(
      Option.some({
        provider: "reintersect",
        identifier: "post:post-12",
        url: conversation,
        title: null,
      }),
    );
  });

  it("resolves a relative permalink against the dashboard", () => {
    const attrs = referenceAttrsForPermalink("/circles/launch/conversation/post-12");

    expect(Option.map(attrs, ({ identifier, url }) => ({ identifier, url }))).toEqual(
      Option.some({
        identifier: "post:post-12",
        url: new URL("/circles/launch/conversation/post-12", DASHBOARD_URL).href,
      }),
    );
  });

  it("keeps a cited turn out of a reference, since the reference would drop the segment", () => {
    expect(referenceAttrsForPermalink(`${RECAP}?source=citation&segment=14`)).toEqual(
      Option.none(),
    );
  });

  it("keeps a reply out of a reference, since the reference would drop the reply", () => {
    expect(
      referenceAttrsForPermalink(`${APP}/circles/launch/conversation/post-12#reply-reply-3`),
    ).toEqual(Option.none());
  });

  it("leaves a Reintersect page that is not a reference alone", () => {
    expect(referenceAttrsForPermalink(`${APP}/circles/launch`)).toEqual(Option.none());
  });

  it("leaves links outside Reintersect alone", () => {
    expect(referenceAttrsForPermalink("https://linear.app/acme/issue/ACME-12")).toEqual(
      Option.none(),
    );
    expect(referenceAttrsForPermalink("https://example.com/pricing")).toEqual(Option.none());
  });

  it("leaves a permalink on an unknown origin alone", () => {
    expect(
      referenceAttrsForPermalink("https://elsewhere.example/circles/launch/conversation/post-12"),
    ).toEqual(Option.none());
  });
});
