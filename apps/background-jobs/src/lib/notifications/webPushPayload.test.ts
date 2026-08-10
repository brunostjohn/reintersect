import { NotificationSchema, WebPushPayloadSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { parse } from "superjson";
import { assert, describe, expect, it } from "vitest";
import { MAX_WEB_PUSH_PLAINTEXT_BYTES, serializeWebPushPayload } from "./webPushPayload";

const notification = {
  id: "notification-id",
  memberId: "member-id",
  subject: "Test notification",
  body: "Notification body",
  isRead: false,
  isArchived: false,
  isSnoozed: false,
  snoozedUntil: null,
  deliveredAt: [],
  createdAt: new Date("2026-07-23T12:00:00.000Z"),
  updatedAt: new Date("2026-07-23T12:00:00.000Z"),
  readAt: null,
  firstSeenAt: null,
  archivedAt: null,
  avatar: null,
  primaryActionLabel: null,
  primaryActionUrl: null,
  secondaryActionLabel: null,
  secondaryActionUrl: null,
  tags: ["messages"],
  deleteKeys: [],
  readKeys: [],
  data: {},
  redirectUrl: "/people/sender-id",
  notificationType: "new-direct-message",
};
const delivery = { ...notification, organizationId: "organization-id" };

const byteLength = (value: string) => new TextEncoder().encode(value).byteLength;

const LegacyWebPushPayloadSchema = Schema.Struct({
  type: Schema.Literal("newNotification"),
  data: NotificationSchema,
  dismissedNotificationIds: Schema.optional(Schema.Array(Schema.String)),
});

describe("serializeWebPushPayload", () => {
  it("preserves notifications that already fit", () => {
    const payload = serializeWebPushPayload({
      dismissedNotificationIds: ["dismissed-notification"],
      delivery,
    });

    assert(payload !== undefined);
    expect(Schema.decodeUnknownSync(WebPushPayloadSchema)(parse(payload))).toEqual({
      type: "newNotification",
      data: delivery,
      dismissedNotificationIds: ["dismissed-notification"],
    });
  });

  it("keeps rollout payloads readable by legacy service workers", () => {
    const payload = serializeWebPushPayload({
      dismissedNotificationIds: [],
      delivery,
    });

    assert(payload !== undefined);
    const decoded = Schema.decodeUnknownSync(LegacyWebPushPayloadSchema)(parse(payload));
    expect(decoded.data.id).toBe(notification.id);
  });

  it("truncates Unicode bodies to the plaintext byte limit", () => {
    const payload = serializeWebPushPayload({
      dismissedNotificationIds: Array.from({ length: 16 }, (_, index) => `dismissed-${index}`),
      delivery: {
        ...delivery,
        body: '😀 quoted \\" body '.repeat(1000),
      },
    });

    assert(payload !== undefined);
    expect(byteLength(payload)).toBeLessThanOrEqual(MAX_WEB_PUSH_PLAINTEXT_BYTES);

    const decoded = Schema.decodeUnknownSync(WebPushPayloadSchema)(parse(payload));
    expect(decoded.data.body).toMatch(/…$/u);
    expect(decoded.data.body).not.toContain("�");
  });

  it("truncates the subject when an empty body is still too large", () => {
    const payload = serializeWebPushPayload({
      dismissedNotificationIds: [],
      delivery: {
        ...delivery,
        subject: "Long subject ".repeat(1000),
        body: "Long body ".repeat(1000),
      },
    });

    assert(payload !== undefined);
    expect(byteLength(payload)).toBeLessThanOrEqual(MAX_WEB_PUSH_PLAINTEXT_BYTES);

    const decoded = Schema.decodeUnknownSync(WebPushPayloadSchema)(parse(payload));
    expect(decoded.data.body).toBe("");
    expect(decoded.data.subject).toMatch(/…$/u);
  });

  it("rejects envelopes whose non-visible metadata cannot fit", () => {
    expect(
      serializeWebPushPayload({
        dismissedNotificationIds: [],
        delivery: {
          ...delivery,
          body: "",
          data: { value: "x".repeat(5000) },
        },
      }),
    ).toBeUndefined();
  });
});
