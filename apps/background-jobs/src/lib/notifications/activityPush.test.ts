import { describe, expect, it } from "@effect/vitest";
import { HashMap } from "effect";
import { NO_ACTIVITY_PUSHES, pushDeliveries } from "./activityPush";

const delivery = (memberId: string) => ({
  id: `notification-${memberId}`,
  memberId,
  subject: "Ada mentioned you",
  body: "Can you check the rate limits?",
  isRead: false,
  isArchived: false,
  isSnoozed: false,
  snoozedUntil: null,
  deliveredAt: [],
  createdAt: new Date("2026-10-11T09:00:00.000Z"),
  updatedAt: new Date("2026-10-11T09:00:00.000Z"),
  readAt: null,
  firstSeenAt: null,
  archivedAt: null,
  avatar: null,
  primaryActionLabel: null,
  primaryActionUrl: null,
  secondaryActionLabel: null,
  secondaryActionUrl: null,
  tags: [],
  deleteKeys: [],
  readKeys: [],
  data: { workflow: "person-mentioned" },
  redirectUrl: null,
  notificationType: "person-mentioned-in-comment",
  organizationId: "organization-id",
});

describe("activity push policy", () => {
  it("pushes only members whose signal needs them and stacks the push under the subject", () => {
    const pushed = pushDeliveries([delivery("me"), delivery("them")], {
      needsYouSubjects: HashMap.make(["me", "conversation:post-1"]),
    });

    expect(pushed).toMatchObject([
      {
        memberId: "me",
        data: {
          browserTag: "conversation:post-1",
          browserRenotify: true,
          activitySubjectKey: "conversation:post-1",
        },
      },
    ]);
  });

  it("pushes nobody for a kind with no Activity request", () => {
    expect(pushDeliveries([delivery("me")], NO_ACTIVITY_PUSHES)).toEqual([]);
  });
});
