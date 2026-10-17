/// <reference types="jest" />

import { dmCallHref, dmChatHref, dmRecapHref, resolveDmCallEntry } from "./dmCallRoutes";

const LOCATION = { partnerMemberId: "member-sam", callId: "call-1" };

describe("dmCallHref", () => {
  it("opens the call route the push and Home links land on", () => {
    expect(dmCallHref(LOCATION)).toStrictEqual({
      pathname: "/person/[id]/call/[callId]",
      params: { id: "member-sam", callId: "call-1" },
    });
  });

  it("carries how the call was entered", () => {
    expect(dmCallHref(LOCATION, { skipPreview: true, source: "dm_ring" })).toStrictEqual({
      pathname: "/person/[id]/call/[callId]",
      params: { id: "member-sam", callId: "call-1", skip: "1", source: "dm_ring" },
    });
    expect(dmCallHref(LOCATION, { skipPreview: false, source: "dm_chat" })).toStrictEqual({
      pathname: "/person/[id]/call/[callId]",
      params: { id: "member-sam", callId: "call-1", skip: "0", source: "dm_chat" },
    });
  });
});

describe("dmRecapHref and dmChatHref", () => {
  it("point at the recap and the chat of the same person", () => {
    expect(dmRecapHref(LOCATION)).toStrictEqual({
      pathname: "/person/[id]/call/[callId]/summary",
      params: { id: "member-sam", callId: "call-1" },
    });
    expect(dmChatHref("member-sam")).toStrictEqual({
      pathname: "/person/[id]",
      params: { id: "member-sam" },
    });
  });
});

describe("resolveDmCallEntry", () => {
  it("keeps the entry an in-app action asked for", () => {
    expect(resolveDmCallEntry({ skip: "1", source: "dm_header" }, false)).toStrictEqual({
      skipPreview: true,
      source: "dm_header",
    });
    expect(resolveDmCallEntry({ skip: "0", source: "dm_chat" }, true)).toStrictEqual({
      skipPreview: false,
      source: "dm_chat",
    });
  });

  it("joins a ringing call straight away when opened from a push or a bare link", () => {
    expect(resolveDmCallEntry({}, true)).toStrictEqual({ skipPreview: true, source: "direct" });
  });

  it("shows the preview for a bare link to a call that is not ringing the viewer", () => {
    expect(resolveDmCallEntry({}, false)).toStrictEqual({ skipPreview: false, source: "direct" });
  });

  it("ignores entry params it does not recognise", () => {
    expect(resolveDmCallEntry({ skip: "yes", source: "dm_ring" }, false)).toStrictEqual({
      skipPreview: false,
      source: "direct",
    });
    expect(resolveDmCallEntry({ skip: "1", source: "guest_link" }, true)).toStrictEqual({
      skipPreview: true,
      source: "direct",
    });
  });
});
