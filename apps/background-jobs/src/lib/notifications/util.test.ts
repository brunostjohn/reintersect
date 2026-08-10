import { describe, expect, it } from "@effect/vitest";
import { RedisClientService } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { afterEach, vi } from "vitest";
import { publishNotifications } from "./util";

const sentryMock = vi.hoisted(() => ({ captureException: vi.fn() }));

vi.mock("@sentry/bun", () => sentryMock);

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

afterEach(() => {
  sentryMock.captureException.mockClear();
});

describe("publishNotifications", () => {
  it.effect("reports Redis delivery errors without failing notification creation", () => {
    const pipeline = {
      exec: () => Promise.reject(new Error("Redis unavailable")),
      publish: vi.fn(),
    };
    const redisLayer = Layer.succeed(RedisClientService, {
      getConnection: { pipeline: () => pipeline },
    } as never);

    return Effect.gen(function* () {
      yield* publishNotifications([{ ...notification, organizationId: "organization-id" }]);

      expect(pipeline.publish).toHaveBeenCalledOnce();
      expect(pipeline.publish).toHaveBeenCalledWith(
        "reintersect::notifications::{member-id}",
        expect.stringContaining("organization-id"),
      );
      expect(sentryMock.captureException).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(redisLayer));
  });
});
