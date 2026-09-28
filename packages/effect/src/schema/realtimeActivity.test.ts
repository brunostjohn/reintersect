import { Duration, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  ActivityInvalidationSchema,
  ActivityStateSchema,
  orgActivityChannel,
  presenceInstanceMember,
  TYPING_TTL,
  typingRedisKey,
  viewingRedisKey,
} from "./realtimeActivity";

describe("presence keys", () => {
  it("pins the typing key for every scope kind", () => {
    expect(typingRedisKey({ kind: "message", memberId: "member-b" }, "member-a")).toBe(
      "reintersect::presence::messages::dm::{member-a}:{member-b}::typing",
    );
    expect(typingRedisKey({ kind: "message", memberId: "member-a" }, "member-b")).toBe(
      "reintersect::presence::messages::dm::{member-a}:{member-b}::typing",
    );
    expect(typingRedisKey({ kind: "post", postId: "post-1" }, "member-a")).toBe(
      "reintersect::presence::post::{post-1}::typing",
    );
    expect(
      typingRedisKey({ kind: "reply", postId: "post-1", commentId: "comment-1" }, "member-a"),
    ).toBe("reintersect::presence::post::{post-1}::comment::{comment-1}::typing");
    expect(
      typingRedisKey({ kind: "agentConversation", conversationId: "conversation-1" }, "member-a"),
    ).toBe("reintersect::presence::agentConversation::{conversation-1}::typing");
  });

  it("pins the viewing key and the org channel", () => {
    expect(viewingRedisKey("post-1")).toBe("reintersect::presence::post::{post-1}::viewing");
    expect(orgActivityChannel("org-1")).toBe("reintersect::presence::org::{org-1}");
  });

  it("keeps the typing lifetime at ten seconds", () => {
    expect(Duration.toMillis(TYPING_TTL)).toBe(10_000);
  });

  it("encodes the invalidation payload as a scope key object", () => {
    const encoded = Schema.encodeSync(Schema.parseJson(ActivityInvalidationSchema))({
      scopeKey: "post:post-1:typing",
    });

    expect(encoded).toBe('{"scopeKey":"post:post-1:typing"}');
  });

  it("joins an instance member that splits back to the member id", () => {
    const instance = presenceInstanceMember({ memberId: "member-a", connectionId: "conn:1" });

    expect(instance).toBe("member-a:conn:1");
    expect(instance.split(":", 1)[0]).toBe("member-a");
  });
});

describe("ActivityStateSchema", () => {
  it("defaults the presence fields absent from pre-rollout payloads", () => {
    const decoded = Schema.decodeUnknownSync(ActivityStateSchema)({
      observedPostIds: [],
      watchedTypingScopes: [],
      viewingPostId: null,
    });

    expect(decoded.focused).toBe(false);
    expect(decoded.viewingDmMemberId).toBeNull();
  });

  it("keeps explicitly sent presence fields", () => {
    const decoded = Schema.decodeUnknownSync(ActivityStateSchema)({
      observedPostIds: [],
      watchedTypingScopes: [],
      viewingPostId: null,
      focused: true,
      viewingDmMemberId: "member-1",
    });

    expect(decoded.focused).toBe(true);
    expect(decoded.viewingDmMemberId).toBe("member-1");
  });
});
