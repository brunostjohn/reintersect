import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import {
  AgentConversationNotificationKeySchema,
  AppPublishRequestNotificationKeySchema,
  AppStreamNotificationKeySchema,
  CallMirrorNotificationKeySchema,
  CallNotificationKeySchema,
  ChatMessageNotificationKeySchema,
  NotificationKeySchema,
  NotificationKeys,
  StoryNotificationKeySchema,
  TeamNotificationKeySchema,
} from "./notificationKeys";

describe("notification keys", () => {
  it("accepts canonical team resource keys", () => {
    expect(Schema.decodeUnknownSync(TeamNotificationKeySchema)("team::team-id")).toBe(
      NotificationKeys.team("team-id"),
    );
  });

  it("creates a canonical decision resource key", () => {
    expect(NotificationKeys.decision("decision-id")).toBe("decision::decision-id");
  });

  it("rejects removed member-scoped team keys", () => {
    expect(() =>
      Schema.decodeUnknownSync(TeamNotificationKeySchema)("team::team-id::member::member-id"),
    ).toThrow();
  });

  it("round-trips per-grantee agent conversation share keys", () => {
    const key = NotificationKeys.agentConversationShare("conversation-id", "member-id");

    expect(key).toBe("agentConversation::conversation-id::share::member-id");
    expect(Schema.decodeUnknownSync(AgentConversationNotificationKeySchema)(key)).toBe(key);
    expect(key).not.toBe(NotificationKeys.agentConversation("conversation-id"));
  });

  it("round-trips app stream keys", () => {
    const key = NotificationKeys.appStream("stream-id");

    expect(key).toBe("appStream::stream-id");
    expect(Schema.decodeUnknownSync(AppStreamNotificationKeySchema)(key)).toBe(key);
  });

  it("rejects other prefixes as app stream keys", () => {
    expect(() =>
      Schema.decodeUnknownSync(AppStreamNotificationKeySchema)("post::stream-id"),
    ).toThrow();
  });

  it("round-trips call mirror keys without overlapping call keys", () => {
    const key = NotificationKeys.callMirror("mirror-id");

    expect(key).toBe("callMirror::mirror-id");
    expect(Schema.decodeUnknownSync(CallMirrorNotificationKeySchema)(key)).toBe(key);
    expect(Schema.decodeUnknownSync(NotificationKeySchema)(key)).toBe(key);
    expect(() => Schema.decodeUnknownSync(CallNotificationKeySchema)(key)).toThrow();
  });

  it("accepts app stream keys in the notification key union", () => {
    const key = NotificationKeys.appStream("stream-id");

    expect(Schema.decodeUnknownSync(NotificationKeySchema)(key)).toBe(key);
  });

  it("round-trips chat message keys through the notification key union", () => {
    const key = NotificationKeys.chatMessage("message-id");

    expect(key).toBe("chatMessage::message-id");
    expect(Schema.decodeUnknownSync(ChatMessageNotificationKeySchema)(key)).toBe(key);
    expect(Schema.decodeUnknownSync(NotificationKeySchema)(key)).toBe(key);
    expect(() =>
      Schema.decodeUnknownSync(ChatMessageNotificationKeySchema)("reply::message-id"),
    ).toThrow();
  });

  it("round-trips app publish request keys in the notification key union", () => {
    const key = NotificationKeys.appPublishRequest("request-id");

    expect(key).toBe("appPublishRequest::request-id");
    expect(Schema.decodeUnknownSync(AppPublishRequestNotificationKeySchema)(key)).toBe(key);
    expect(Schema.decodeUnknownSync(NotificationKeySchema)(key)).toBe(key);
    expect(() =>
      Schema.decodeUnknownSync(AppPublishRequestNotificationKeySchema)(
        "appPublishRequest::request-id::member::member-id",
      ),
    ).toThrow();
  });

  it("round-trips story keys through the notification key union", () => {
    const key = NotificationKeys.story("story-id");

    expect(key).toBe("story::story-id");
    expect(Schema.decodeUnknownSync(StoryNotificationKeySchema)(key)).toBe(key);
    expect(Schema.decodeUnknownSync(NotificationKeySchema)(key)).toBe(key);
    expect(() => Schema.decodeUnknownSync(StoryNotificationKeySchema)("post::story-id")).toThrow();
  });
});
