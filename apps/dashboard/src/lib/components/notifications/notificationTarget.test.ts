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
    ).toEqual({ postId: "post-1", replyId: "reply-1" });
  });

  it("preloads the parent row for a canonical subreply permalink", () => {
    expect(
      resolveNotificationPrefetchTarget(
        "https://app.reintersect.com/circles/all-hands/conversation/post-1#reply-parent-1-subreply-child-1",
        APP_URL,
      ),
    ).toEqual({ postId: "post-1", replyId: "parent-1" });
  });

  it("ignores legacy comment hashes while still preloading the post", () => {
    expect(
      resolveNotificationPrefetchTarget(
        "/circles/all-hands/conversation/post-1#comment-reply-1",
        APP_URL,
      ),
    ).toEqual({ postId: "post-1", replyId: undefined });
  });

  it("does not preload non-post notifications", () => {
    expect(resolveNotificationPrefetchTarget("/circles/all-hands", APP_URL)).toBeUndefined();
  });

  it("does not infer a target from unrelated paths", () => {
    expect(
      resolveNotificationPrefetchTarget(
        "/people/person-1?next=/circles/all-hands/conversation/post-1#reply-reply-1",
        APP_URL,
      ),
    ).toBeUndefined();
  });
});
