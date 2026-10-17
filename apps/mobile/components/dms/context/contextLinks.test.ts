/// <reference types="jest" />

import { dmMessageInThread } from "./contextLinks";

const PARTNER = "member-alex";

describe("dmMessageInThread", () => {
  it("finds a message of the open direct message", () => {
    expect(dmMessageInThread("/people/member-alex#message-dm-7", PARTNER)).toBe("dm-7");
  });

  it("leaves a message in someone else's direct messages to the router", () => {
    expect(dmMessageInThread("/people/member-kai#message-dm-7", PARTNER)).toBeNull();
  });

  it("leaves everything that is not a message of this person to the router", () => {
    expect(dmMessageInThread("/people/member-alex", PARTNER)).toBeNull();
    expect(dmMessageInThread("/people/member-alex/call/call-3/summary", PARTNER)).toBeNull();
    expect(dmMessageInThread("/circles/launch#chat-comment-3", PARTNER)).toBeNull();
    expect(
      dmMessageInThread("/circles/launch/conversation/post-9?call=call-2", PARTNER),
    ).toBeNull();
  });
});
