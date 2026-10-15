import { NotificationDeliverySchema, WebPushPayloadSchema } from "@reintersect/effect/schema";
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
const LegacyNotificationDeliverySchema = NotificationDeliverySchema.pipe(
  Schema.omit("deleteKeys", "readKeys"),
  Schema.extend(
    Schema.Struct({
      deleteKeys: Schema.Tuple(),
      readKeys: Schema.Tuple(),
    }),
  ),
);

const byteLength = (value: string) => new TextEncoder().encode(value).byteLength;

describe("serializeWebPushPayload", () => {
  it("preserves notifications that already fit", () => {
    const payload = serializeWebPushPayload({
      dismissedNotificationIds: ["dismissed-notification"],
      delivery,
    });

    assert(payload !== undefined);
    expect(Schema.decodeUnknownSync(WebPushPayloadSchema)(parse(payload))).toEqual({
      type: "newNotification",
      data: {
        id: delivery.id,
        subject: delivery.subject,
        body: delivery.body,
        avatar: delivery.avatar,
        data: delivery.data,
        organizationId: delivery.organizationId,
        redirectUrl: delivery.redirectUrl,
        notificationType: delivery.notificationType,
      },
      dismissedNotificationIds: ["dismissed-notification"],
    });
  });

  it("empties chat message keys in the Push projection for legacy workers", () => {
    const sourceDelivery = {
      ...delivery,
      readKeys: ["chatMessage::message-id"],
      deleteKeys: ["chatMessage::message-id"],
    };
    const originalDelivery = structuredClone(sourceDelivery);
    const payload = serializeWebPushPayload({
      dismissedNotificationIds: [],
      delivery: sourceDelivery,
    });

    assert(payload !== undefined);

    const parsed = parse<{ data: typeof delivery }>(payload);
    expect(parsed.data).toEqual({
      ...sourceDelivery,
      readKeys: [],
      deleteKeys: [],
    });
    expect(sourceDelivery).toEqual(originalDelivery);
    expect(Schema.decodeUnknownSync(LegacyNotificationDeliverySchema)(parsed.data)).toMatchObject({
      readKeys: [],
      deleteKeys: [],
    });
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

  it("drops rich text before fitting the plain-text envelope", () => {
    const richBody = {
      type: "doc",
      content: Array.from({ length: 130 }, (_, index) => ({
        type: "paragraph",
        content: [{ type: "text", text: `Rich paragraph ${index} with filler text.` }],
      })),
    };

    expect(byteLength(JSON.stringify(richBody))).toBeGreaterThan(12_000);

    const payload = serializeWebPushPayload({
      dismissedNotificationIds: [],
      delivery: { ...delivery, richSubject: { type: "doc", content: [] }, richBody },
    });

    assert(payload !== undefined);

    const parsed = parse<{ data: Record<string, unknown> }>(payload);
    expect(parsed.data).not.toHaveProperty("richSubject");
    expect(parsed.data).not.toHaveProperty("richBody");
    expect(parsed.data.body).toBe(delivery.body);
  });

  it("drops null rich text from the payload", () => {
    const payload = serializeWebPushPayload({
      dismissedNotificationIds: [],
      delivery: { ...delivery, richSubject: null, richBody: null },
    });

    assert(payload !== undefined);

    const parsed = parse<{ data: Record<string, unknown> }>(payload);
    expect(parsed.data).not.toHaveProperty("richSubject");
    expect(parsed.data).not.toHaveProperty("richBody");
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
