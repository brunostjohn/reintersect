import { describe, expect, it } from "vitest";
import { resolveNotificationPrefetchTarget } from "./notificationTarget";

const APP_URL = "https://app.reintersect.com";

describe("resolveNotificationPrefetchTarget", () => {
  it("preloads a post and top-level reply from a canonical permalink", () => {
    expect(
      resolveNotificationPrefetchTarget(
        "/circles/all-hands/conversation/post-1#reply-reply-1",
        APP_URL,
      ),
    ).toEqual({ kind: "post", circleSlug: "all-hands", postId: "post-1", replyId: "reply-1" });
  });

  it("preloads the child row targeted by a subreply permalink", () => {
    expect(
      resolveNotificationPrefetchTarget(
        "https://app.reintersect.com/circles/all-hands/conversation/post-1#reply-parent-1-subreply-child-1",
        APP_URL,
      ),
    ).toEqual({ kind: "post", circleSlug: "all-hands", postId: "post-1", replyId: "child-1" });
  });

  it("ignores legacy comment hashes while still preloading the post", () => {
    expect(
      resolveNotificationPrefetchTarget(
        "/circles/all-hands/conversation/post-1#comment-reply-1",
        APP_URL,
      ),
    ).toEqual({ kind: "post", circleSlug: "all-hands", postId: "post-1", replyId: undefined });
  });

  it("resolves a dm target from a people path", () => {
    expect(resolveNotificationPrefetchTarget("/people/person-7", APP_URL)).toEqual({
      kind: "dm",
      memberId: "person-7",
    });
  });

  it("resolves the dm target itself, never the post inside a people query string", () => {
    expect(
      resolveNotificationPrefetchTarget(
        "/people/person-1?next=/circles/all-hands/conversation/post-1#reply-reply-1",
        APP_URL,
      ),
    ).toEqual({ kind: "dm", memberId: "person-1" });
  });

  it("resolves a circle target from a circle feed path", () => {
    expect(resolveNotificationPrefetchTarget("/circles/all-hands", APP_URL)).toEqual({
      kind: "circle",
      circleSlug: "all-hands",
    });
  });

  it("resolves a circle apps target with its stream filter", () => {
    expect(
      resolveNotificationPrefetchTarget(
        "https://app.reintersect.com/circles/all-hands/app-streams?stream=stream-1",
        APP_URL,
      ),
    ).toEqual({
      kind: "circleApps",
      circleSlug: "all-hands",
      streamId: "stream-1",
      showAll: false,
    });
    expect(resolveNotificationPrefetchTarget("/circles/all-hands/app-streams", APP_URL)).toEqual({
      kind: "circleApps",
      circleSlug: "all-hands",
      streamId: undefined,
      showAll: false,
    });
  });

  it("preserves the all-streams scope in app-stream targets", () => {
    expect(
      resolveNotificationPrefetchTarget("/circles/all-hands/app-streams?scope=all", APP_URL),
    ).toEqual({
      kind: "circleApps",
      circleSlug: "all-hands",
      streamId: undefined,
      showAll: true,
    });
  });

  it("resolves an agent conversation target from an agent attention href", () => {
    expect(
      resolveNotificationPrefetchTarget(
        "https://app.reintersect.com/agents/conversation-3",
        APP_URL,
      ),
    ).toEqual({ kind: "agent", conversationId: "conversation-3" });
  });

  it("resolves an agent conversation target from a relative agent href", () => {
    expect(resolveNotificationPrefetchTarget("/agents/conversation-4", APP_URL)).toEqual({
      kind: "agent",
      conversationId: "conversation-4",
    });
  });

  it("keeps the agent conversation target when the href carries a message permalink", () => {
    expect(
      resolveNotificationPrefetchTarget("/agents/conversation-5#message-turn-5", APP_URL),
    ).toEqual({ kind: "agent", conversationId: "conversation-5" });
  });

  it("resolves the conversation an agent started for itself", () => {
    expect(resolveNotificationPrefetchTarget("/agents/conversation-6", APP_URL)).toEqual({
      kind: "agent",
      conversationId: "conversation-6",
    });
  });

  it("does not treat the agent conversation list as a conversation", () => {
    expect(resolveNotificationPrefetchTarget("/agents/all", APP_URL)).toBeUndefined();
  });

  it("does not preload unrelated notifications", () => {
    expect(resolveNotificationPrefetchTarget("/people", APP_URL)).toBeUndefined();
    expect(resolveNotificationPrefetchTarget("/settings", APP_URL)).toBeUndefined();
    expect(resolveNotificationPrefetchTarget("/agents", APP_URL)).toBeUndefined();
  });
});
