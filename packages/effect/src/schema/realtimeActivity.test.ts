import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  ActivityInvalidationSchema,
  ActivitySnapshotSchema,
  ActivityStateSchema,
  activityScopeKey,
  circleChatViewingRedisKey,
  circleViewingKey,
  isMemberStatusScopeKey,
  memberStatusScopeKey,
  orgActivityChannel,
  orgIdleRedisKey,
  orgOnlineRedisKey,
  presenceInstanceMember,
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
    expect(typingRedisKey({ kind: "circle", teamId: "team-1" }, "member-a")).toBe(
      "reintersect::presence::circle::{team-1}::typing",
    );
  });

  it("keys a circle chat scope by the circle alone", () => {
    expect(activityScopeKey({ kind: "circle", teamId: "team-1" }, "member-a")).toBe(
      "circle:team-1:typing",
    );
    expect(activityScopeKey({ kind: "circle", teamId: "team-1" }, "member-b")).toBe(
      "circle:team-1:typing",
    );
  });

  it("pins the viewing key and the org channel", () => {
    expect(viewingRedisKey("post-1")).toBe("reintersect::presence::post::{post-1}::viewing");
    expect(orgActivityChannel("org-1")).toBe("reintersect::presence::org::{org-1}");
  });

  it("keys circle chat viewing by the circle, apart from its typing key", () => {
    expect(circleChatViewingRedisKey("team-1")).toBe(
      "reintersect::presence::circle::{team-1}::chat::viewing",
    );
  });

  it("pins the org online key beside the org channel", () => {
    expect(orgOnlineRedisKey("org-1")).toBe("reintersect::presence::org::{org-1}::online");
  });

  it("pins the org idle key beside the online key", () => {
    expect(orgIdleRedisKey("org-1")).toBe("reintersect::presence::org::{org-1}::idle");
  });

  it("keys member status invalidations apart from every activity scope", () => {
    expect(memberStatusScopeKey("member-a")).toBe("member:member-a:status");
    expect(isMemberStatusScopeKey(memberStatusScopeKey("member-a"))).toBe(true);
    expect(isMemberStatusScopeKey("online")).toBe(false);
    expect(isMemberStatusScopeKey(activityScopeKey({ kind: "post", postId: "p" }, "m"))).toBe(
      false,
    );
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

  it("decodes a watched circle chat typing scope", () => {
    const decoded = Schema.decodeUnknownSync(ActivityStateSchema)({
      observedPostIds: [],
      watchedTypingScopes: [{ kind: "circle", teamId: "team-1" }],
      viewingPostId: null,
    });

    expect(decoded.watchedTypingScopes).toStrictEqual([{ kind: "circle", teamId: "team-1" }]);
  });

  it("decodes a viewed circle view and leaves it unset for clients without circle views", () => {
    const base = { observedPostIds: [], watchedTypingScopes: [], viewingPostId: null };
    const decode = Schema.decodeUnknownSync(ActivityStateSchema);

    expect(decode({ ...base, viewingCircle: { teamId: "team-1", view: "apps" } })).toMatchObject({
      viewingCircle: { teamId: "team-1", view: "apps" },
    });
    expect(decode({ ...base, viewingCircle: null }).viewingCircle).toBeNull();
    expect(decode(base).viewingCircle).toBeUndefined();
    expect(() => decode({ ...base, viewingCircle: { teamId: "team-1", view: "inbox" } })).toThrow();
  });

  it("keys a circle view by the circle and the view", () => {
    expect(circleViewingKey({ teamId: "team-1", view: "board" })).toBe("team-1:board");
    expect(circleViewingKey({ teamId: "team-1", view: "table" })).not.toBe(
      circleViewingKey({ teamId: "team-1", view: "board" }),
    );
  });

  it("leaves online unset for clients that never report it", () => {
    const decoded = Schema.decodeUnknownSync(ActivityStateSchema)({
      observedPostIds: [],
      watchedTypingScopes: [],
      viewingPostId: null,
    });

    expect(decoded.online).toBeUndefined();
    expect(decoded.idle).toBeUndefined();
  });

  it("keeps an idle claim", () => {
    const decoded = Schema.decodeUnknownSync(ActivityStateSchema)({
      observedPostIds: [],
      watchedTypingScopes: [],
      viewingPostId: null,
      online: true,
      idle: true,
    });

    expect(decoded).toMatchObject({ online: true, idle: true });
  });
});

describe("ActivitySnapshotSchema", () => {
  it("decodes online snapshots and changes", () => {
    const decode = Schema.decodeUnknownSync(ActivitySnapshotSchema);

    expect(decode({ kind: "onlineSnapshot", memberIds: ["member-a"] })).toStrictEqual({
      kind: "onlineSnapshot",
      memberIds: ["member-a"],
    });
    expect(
      decode({ kind: "onlineChanged", onlineMemberIds: ["member-b"], offlineMemberIds: [] }),
    ).toStrictEqual({ kind: "onlineChanged", onlineMemberIds: ["member-b"], offlineMemberIds: [] });
  });

  it("decodes idle members on snapshots and changes", () => {
    const decode = Schema.decodeUnknownSync(ActivitySnapshotSchema);

    expect(
      decode({ kind: "onlineSnapshot", memberIds: ["member-a"], idleMemberIds: ["member-a"] }),
    ).toStrictEqual({
      kind: "onlineSnapshot",
      memberIds: ["member-a"],
      idleMemberIds: ["member-a"],
    });
    expect(
      decode({
        kind: "onlineChanged",
        onlineMemberIds: [],
        offlineMemberIds: [],
        idleMemberIds: ["member-a"],
        activeMemberIds: ["member-b"],
      }),
    ).toStrictEqual({
      kind: "onlineChanged",
      onlineMemberIds: [],
      offlineMemberIds: [],
      idleMemberIds: ["member-a"],
      activeMemberIds: ["member-b"],
    });
  });
});
