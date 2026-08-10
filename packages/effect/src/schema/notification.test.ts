import { Schema } from "effect";
import { describe, expect, test } from "vitest";
import { NotificationDeliverySchema, NotificationSchema } from "./notification";
import { NotificationKeys } from "./notificationKeys";

const notificationBase = {
  id: "notification-id",
  memberId: "member-id",
  subject: "Test notification",
  body: "Notification body",
  isRead: false,
  isArchived: false,
  isSnoozed: false,
  snoozedUntil: null,
  readAt: null,
  firstSeenAt: null,
  archivedAt: null,
  avatar: null,
  primaryActionLabel: null,
  primaryActionUrl: null,
  secondaryActionLabel: null,
  secondaryActionUrl: null,
  tags: ["circles"],
  deleteKeys: [NotificationKeys.team("team-id")],
  readKeys: [NotificationKeys.team("team-id")],
  data: {},
  redirectUrl: "/circles/test-circle",
  notificationType: "test-notification",
};

describe("NotificationSchema", () => {
  test("accepts conversation read keys", () => {
    const readKey = NotificationKeys.conversation("member-id");

    expect(readKey).toBe("conversation::member-id");
    expect(
      Schema.decodeUnknownSync(NotificationSchema)({
        ...notificationBase,
        readKeys: [readKey],
        deliveredAt: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      }).readKeys,
    ).toEqual([readKey]);
  });

  test("decodes notification dates from Prisma Date instances", () => {
    const decoded = Schema.decodeUnknownSync(NotificationSchema)({
      ...notificationBase,
      deliveredAt: [new Date("2026-06-02T19:34:10.924Z")],
      createdAt: new Date("2026-06-02T19:34:11.924Z"),
      updatedAt: new Date("2026-06-02T19:34:12.924Z"),
    });

    expect(decoded.createdAt).toBeInstanceOf(Date);
    expect(decoded.createdAt.toISOString()).toBe("2026-06-02T19:34:11.924Z");
  });

  test("decodes notification dates from wire date strings", () => {
    const decoded = Schema.decodeUnknownSync(NotificationSchema)({
      ...notificationBase,
      deliveredAt: ["2026-06-02T19:34:10.924Z"],
      createdAt: "2026-06-02T19:34:11.924Z",
      updatedAt: "2026-06-02T19:34:12.924Z",
    });

    expect(decoded.createdAt).toBeInstanceOf(Date);
    expect(decoded.createdAt.toISOString()).toBe("2026-06-02T19:34:11.924Z");
  });

  test("encodes notification dates from decoded Date instances", () => {
    const encoded = Schema.encodeSync(NotificationSchema)({
      ...notificationBase,
      deliveredAt: [new Date("2026-06-02T19:34:10.924Z")],
      createdAt: new Date("2026-06-02T19:34:11.924Z"),
      updatedAt: new Date("2026-06-02T19:34:12.924Z"),
    });

    expect(encoded.createdAt).toBe("2026-06-02T19:34:11.924Z");
  });
});

describe("NotificationDeliverySchema", () => {
  test("adds organization routing without changing the legacy notification shape", () => {
    const decoded = Schema.decodeUnknownSync(NotificationDeliverySchema)({
      organizationId: "organization-id",
      ...notificationBase,
      deliveredAt: [],
      createdAt: "2026-06-02T19:34:11.924Z",
      updatedAt: "2026-06-02T19:34:12.924Z",
    });

    expect(decoded.organizationId).toBe("organization-id");
    expect(decoded.id).toBe("notification-id");
    expect(Schema.decodeUnknownSync(NotificationSchema)(decoded).id).toBe("notification-id");
  });

  test("accepts legacy deliveries without organization routing", () => {
    const decoded = Schema.decodeUnknownSync(NotificationDeliverySchema)({
      ...notificationBase,
      deliveredAt: [],
      createdAt: "2026-06-02T19:34:11.924Z",
      updatedAt: "2026-06-02T19:34:12.924Z",
    });

    expect(decoded.organizationId).toBeUndefined();
    expect(decoded.id).toBe("notification-id");
  });
});
