import { describe, expect, it } from "vitest";
import {
  aboutHref,
  aboutUrl,
  circleAboutPath,
  openAboutFrom,
  openPaneConversationId,
  paneContentOf,
  paneHref,
  paneUrl,
} from "./paneUrls";

const BOARD = new URL("https://app.reintersect.com/circles/launch/board?view=compact#reply-r1");

describe("paneUrl", () => {
  it("opens a conversation with ?c and keeps the other params", () => {
    expect(paneUrl(BOARD, "post-1").toString()).toBe(
      "https://app.reintersect.com/circles/launch/board?view=compact&c=post-1",
    );
  });

  it("replaces an open About with the conversation", () => {
    const about = new URL("https://app.reintersect.com/circles/launch?about&tab=needsMe");

    expect(paneUrl(about, "post-1").toString()).toBe(
      "https://app.reintersect.com/circles/launch?tab=needsMe&c=post-1",
    );
  });

  it("clears ?c when the pane closes", () => {
    const open = new URL("https://app.reintersect.com/circles/launch?c=post-1&tab=needsMe");

    expect(paneUrl(open, null).toString()).toBe(
      "https://app.reintersect.com/circles/launch?tab=needsMe",
    );
  });
});

describe("paneHref", () => {
  it("stays on the current view when the pane opens from a view", () => {
    expect(paneHref({ url: BOARD, teamSlug: "launch", postId: "post-2", canonical: false })).toBe(
      "/circles/launch/board?view=compact&c=post-2",
    );
  });

  it("moves between canonical conversation URLs and back to the chat", () => {
    expect(paneHref({ url: BOARD, teamSlug: "launch", postId: "post-2", canonical: true })).toBe(
      "/circles/launch/conversation/post-2",
    );
    expect(paneHref({ url: BOARD, teamSlug: "launch", postId: null, canonical: true })).toBe(
      "/circles/launch",
    );
  });
});

describe("openPaneConversationId", () => {
  const deepLink = new URL("https://app.reintersect.com/circles/launch/conversations?c=post-1");

  it("prefers the conversation a phone opened with shallow routing", () => {
    expect(openPaneConversationId({ url: deepLink, state: { circlePane: "post-2" } })).toBe(
      "post-2",
    );
  });

  it("falls back to the ?c deep link", () => {
    expect(openPaneConversationId({ url: deepLink, state: {} })).toBe("post-1");
    expect(openPaneConversationId({ url: BOARD, state: {} })).toBeUndefined();
  });
});

describe("aboutUrl", () => {
  it("opens About as a bare ?about flag and keeps the other params", () => {
    expect(aboutUrl(BOARD, true).toString()).toBe(
      "https://app.reintersect.com/circles/launch/board?view=compact&about",
    );
  });

  it("replaces an open conversation with About", () => {
    const conversation = new URL("https://app.reintersect.com/circles/launch?c=post-1");

    expect(aboutUrl(conversation, true).toString()).toBe(
      "https://app.reintersect.com/circles/launch?about",
    );
  });

  it("clears ?about when About closes", () => {
    const about = new URL("https://app.reintersect.com/circles/launch/board?about&view=compact");

    expect(aboutUrl(about, false).toString()).toBe(
      "https://app.reintersect.com/circles/launch/board?view=compact",
    );
  });
});

describe("aboutHref", () => {
  it("stays on the current view when About opens from a view", () => {
    expect(aboutHref({ url: BOARD, teamSlug: "launch", open: true, canonical: false })).toBe(
      "/circles/launch/board?view=compact&about",
    );
  });

  it("leaves a canonical conversation URL for the chat with About open", () => {
    expect(aboutHref({ url: BOARD, teamSlug: "launch", open: true, canonical: true })).toBe(
      "/circles/launch?about",
    );
    expect(circleAboutPath("launch")).toBe("/circles/launch?about");
  });
});

describe("openAboutFrom", () => {
  it("reads the ?about flag with or without a value", () => {
    const bare = new URL("https://app.reintersect.com/circles/launch?about");
    const valued = new URL("https://app.reintersect.com/circles/launch?about=");

    expect(openAboutFrom({ url: bare, state: {} })).toBe(true);
    expect(openAboutFrom({ url: valued, state: {} })).toBe(true);
    expect(openAboutFrom({ url: BOARD, state: {} })).toBe(false);
  });

  it("honours the About a phone opened with shallow routing", () => {
    expect(openAboutFrom({ url: BOARD, state: { circleAbout: true } })).toBe(true);
  });
});

describe("paneContentOf", () => {
  it("shows the conversation when both a conversation and About are asked for", () => {
    expect(paneContentOf({ conversationId: "post-1", aboutOpen: true })).toEqual({
      kind: "conversation",
      postId: "post-1",
    });
  });

  it("shows About on its own and nothing when neither is open", () => {
    expect(paneContentOf({ conversationId: undefined, aboutOpen: true })).toEqual({
      kind: "about",
    });
    expect(paneContentOf({ conversationId: undefined, aboutOpen: false })).toBeUndefined();
  });
});
