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
    ).toEqual({ kind: "post", postId: "post-1", replyId: "reply-1" });
  });

  it("preloads the parent row for a canonical subreply permalink", () => {
    expect(
      resolveNotificationPrefetchTarget(
        "https://app.reintersect.com/circles/all-hands/conversation/post-1#reply-parent-1-subreply-child-1",
        APP_URL,
      ),
    ).toEqual({ kind: "post", postId: "post-1", replyId: "parent-1" });
  });

  it("ignores legacy comment hashes while still preloading the post", () => {
    expect(
      resolveNotificationPrefetchTarget(
        "/circles/all-hands/conversation/post-1#comment-reply-1",
        APP_URL,
      ),
    ).toEqual({ kind: "post", postId: "post-1", replyId: undefined });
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

  it("does not preload unrelated notifications", () => {
    expect(resolveNotificationPrefetchTarget("/people", APP_URL)).toBeUndefined();
    expect(resolveNotificationPrefetchTarget("/settings", APP_URL)).toBeUndefined();
  });
});
