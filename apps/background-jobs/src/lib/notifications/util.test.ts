import { NotificationKeys, NotificationSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { parse } from "superjson";
import { describe, expect, test } from "vitest";
import { serializeNotification } from "@/lib/notifications/util";

describe("serializeNotification", () => {
  test("serializes Prisma-style notification rows with Date fields", () => {
    const notification = {
      id: "notification-id",
      memberId: "member-id",
      subject: "Test notification",
      body: "Notification body",
      isRead: false,
      isArchived: false,
      isSnoozed: false,
      snoozedUntil: null,
      deliveredAt: [new Date("2026-06-02T19:34:11.924Z")],
      createdAt: new Date("2026-06-02T19:34:11.924Z"),
      updatedAt: new Date("2026-06-02T19:34:12.924Z"),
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

    const serialized = serializeNotification(notification);
    const parsed = parse(serialized);
    const decoded = Schema.decodeUnknownSync(NotificationSchema)(parsed);

    expect(decoded.createdAt).toBeInstanceOf(Date);
    expect(decoded.createdAt.toISOString()).toBe("2026-06-02T19:34:11.924Z");
  });
});
