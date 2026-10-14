import { describe, expect, it } from "vitest";
import {
  connectConversationPagePath,
  connectMessagePagePath,
  connectStartUrl,
  connectViewerApiUrl,
  connectViewerSignInPath,
  connectViewerSignOutPath,
  connectViewerStartAction,
  isConnectViewerPath,
  viewerConversationTarget,
  viewerReturnTo,
} from "./links";

const VIEW = { connectionId: "cmconnect7k2m9x", key: "q3Vb8Zp1-xY_4mT0" };

describe("connectStartUrl", () => {
  it("sends the reader to the dashboard's conversion start for this link", () => {
    expect(connectStartUrl({ ...VIEW, dashboardOrigin: "https://app.reintersect.com" })).toBe(
      "https://app.reintersect.com/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0/start",
    );
  });
});

describe("viewer routes on the share origin", () => {
  it("reads the viewer's data through a same-origin API under the cookie's path", () => {
    expect(connectViewerApiUrl({ ...VIEW, origin: "https://shared.reintersect.com/" })).toBe(
      "https://shared.reintersect.com/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0/api",
    );
  });

  it("signs in through the share app so the reader comes back to the same page", () => {
    expect(
      connectViewerSignInPath({ ...VIEW, returnTo: "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0" }),
    ).toBe(
      "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0/auth/begin?return=%2Fconnect%2Fcmconnect7k2m9x%2Fq3Vb8Zp1-xY_4mT0",
    );
    expect(connectViewerSignInPath({ ...VIEW, returnTo: null })).toBe(
      "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0/auth/begin",
    );
  });

  it("signs out and starts a workspace through share app routes and actions", () => {
    expect(connectViewerSignOutPath(VIEW)).toBe(
      "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0/auth/signout",
    );
    expect(connectViewerStartAction(VIEW)).toBe("/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0?/start");
  });
});

describe("viewerReturnTo", () => {
  const HOME = "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0";

  it("keeps the card a gated reader came from so the open is attributed after sign-in", () => {
    expect(viewerReturnTo({ path: HOME, openedFrom: "slack_card" })).toBe(
      `${HOME}?from=slack_card`,
    );
    expect(
      viewerReturnTo({ path: `${HOME}/c/post_1?reply=reply_2`, openedFrom: "discord_card" }),
    ).toBe(`${HOME}/c/post_1?reply=reply_2&from=discord_card`);
  });

  it("leaves a page opened some other way as it is", () => {
    expect(viewerReturnTo({ path: HOME, openedFrom: undefined })).toBe(HOME);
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

describe("connectMessagePagePath", () => {
  it("keeps a linked message in the query, where the server and the sign-in return can read it", () => {
    expect(connectMessagePagePath({ ...VIEW, messageId: "message_2" })).toBe(
      "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0?message=message_2",
    );
    expect(connectMessagePagePath({ ...VIEW, messageId: null })).toBe(
      "/connect/cmconnect7k2m9x/q3Vb8Zp1-xY_4mT0",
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
