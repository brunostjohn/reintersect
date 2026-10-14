import type { PromiseLinkSource } from "./promiseHref";
import { describe, expect, it } from "vitest";
import { promiseHref } from "./promiseHref";

const NOWHERE: PromiseLinkSource = {
  source: "dm",
  dmMessageId: null,
  chatMessageId: null,
  callId: null,
  teamId: null,
  postId: null,
};

const PLACE = { partnerId: "member-fabia", teamSlug: "launch" };

describe("promiseHref", () => {
  it("opens the direct message where it was said", () => {
    expect(promiseHref({ ...NOWHERE, dmMessageId: "dm-1" }, PLACE)).toBe(
      "/people/member-fabia#message-dm-1",
    );
  });

  it("opens the circle chat at the message", () => {
    const row: PromiseLinkSource = {
      ...NOWHERE,
      source: "circleChat",
      chatMessageId: "message-1",
      teamId: "circle-1",
    };

    expect(promiseHref(row, PLACE)).toBe("/circles/launch#chat-message-1");
    expect(promiseHref(row, { ...PLACE, teamSlug: null })).toBeNull();
  });

  it("opens the recap of a one-to-one call and the call card of a circle call", () => {
    const direct: PromiseLinkSource = { ...NOWHERE, source: "call", callId: "call-1" };
    const inCircle: PromiseLinkSource = { ...direct, teamId: "circle-1", postId: "post-1" };

    expect(promiseHref(direct, PLACE)).toBe("/people/member-fabia/call/call-1/summary");
    expect(promiseHref(inCircle, PLACE)).toBe("/circles/launch/conversation/post-1?call=call-1");
    expect(promiseHref({ ...inCircle, postId: null }, PLACE)).toBeNull();
  });

  it("has no link when the line or the person it was said to is unknown", () => {
    expect(promiseHref(NOWHERE, PLACE)).toBeNull();
    expect(
      promiseHref({ ...NOWHERE, dmMessageId: "dm-1" }, { ...PLACE, partnerId: null }),
    ).toBeNull();
  });
});
