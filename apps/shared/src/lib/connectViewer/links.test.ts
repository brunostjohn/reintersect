import { describe, expect, it } from "vitest";
import {
  connectConversationPagePath,
  connectStartUrl,
  isConnectViewerPath,
  viewerConversationTarget,
} from "./links";

const VIEW = { connectionId: "cmconnect7k2m9x", key: "q3Vb8Zp1-xY_4mT0" };

describe("connectStartUrl", () => {
  it("sends the reader to the dashboard's conversion start for this link", () => {
    expect(connectStartUrl({ ...VIEW, dashboardOrigin: "https://app.reintersect.com" })).toBe(
      "https://app.reintersect.com/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0/start",
    );
  });
});

describe("connectConversationPagePath", () => {
  it("keeps a reply permalink in the query, where the server can read it", () => {
    expect(connectConversationPagePath({ ...VIEW, postId: "post_1", replyId: "reply_2" })).toBe(
      "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0/c/post_1?reply=reply_2",
    );
    expect(connectConversationPagePath({ ...VIEW, postId: "post_1", replyId: null })).toBe(
      "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0/c/post_1",
    );
  });
});

describe("viewerConversationTarget", () => {
  it("lands on the reply the query names", () => {
    expect(viewerConversationTarget({ replyId: "reply_2", hash: "#reply-reply_2" })).toEqual({
      kind: "reply",
      replyId: "reply_2",
    });
  });

  it("lands on the decision from its hash", () => {
    expect(viewerConversationTarget({ replyId: null, hash: "#decision" })).toEqual({
      kind: "decision",
    });
  });

  it("ignores a reply hash the server never saw", () => {
    expect(viewerConversationTarget({ replyId: null, hash: "#reply-reply_2" })).toBeNull();
  });
});

describe("isConnectViewerPath", () => {
  it.each([
    ["/connect/cmconnect7k2m9x/not.a.key", true],
    ["/connect/cmconnect7k2m9x/q3Vb8Zp1/c/post 1", true],
    ["/connect/join/inviteOpen7k2m9x", false],
    ["/connect/cmconnect7k2m9x", false],
    ["/call/rcp4k2m9x7shared", false],
  ])("tells whether %s is a read-only link", (pathname, viewer) => {
    expect(isConnectViewerPath(pathname)).toBe(viewer);
  });
});
