import type { ActivityPlan } from "./activityWriter";
import { describe, expect, it } from "@effect/vitest";
import { HashSet, Option } from "effect";
import { EMPTY_ACTIVITY_FACTS } from "./activityFields";
import { activityPushPolicy, LEGACY_PUSH_POLICY, pushDeliveries } from "./activityPush";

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

const event = (memberId: string, tier: "needsYou" | "worthKnowing") => ({
  memberId,
  subjectKey: "conversation:post-1",
  classification: {
    subjectKind: "conversation" as const,
    subjectId: "post-1",
    reason: tier === "needsYou" ? ("mentioned" as const) : ("inConversation" as const),
    tier,
    verb: null,
    target: null,
    actorId: null,
    sourceKey: Option.none(),
  },
});

const plan = (events: ActivityPlan["events"]): ActivityPlan => ({
  kind: Option.some("new-post-activity"),
  facts: EMPTY_ACTIVITY_FACTS,
  deleteKeys: [],
  events,
  actorRefs: [],
});

describe("activity push policy", () => {
  it("pushes everyone outside the flag exactly as before", () => {
    const pushes = pushDeliveries([delivery("legacy")], LEGACY_PUSH_POLICY);

    expect(pushes).toStrictEqual([delivery("legacy")]);
  });

  it("pushes needs-you events and stacks them under the subject", () => {
    const policy = activityPushPolicy({
      activityMemberIds: HashSet.fromIterable(["me", "them"]),
      plan: Option.some(plan([event("me", "needsYou"), event("them", "worthKnowing")])),
    });

    const pushes = pushDeliveries([delivery("me"), delivery("them")], policy);

    expect(pushes.map(({ memberId }) => memberId)).toStrictEqual(["me"]);
    expect(pushes[0]?.data).toStrictEqual({
      workflow: "person-mentioned",
      browserTag: "conversation:post-1",
      browserRenotify: true,
      activitySubjectKey: "conversation:post-1",
    });
  });

  it("never pushes a kind that has no Activity placement inside the flag", () => {
    const policy = activityPushPolicy({
      activityMemberIds: HashSet.fromIterable(["me"]),
      plan: Option.some(plan([])),
    });

    expect(pushDeliveries([delivery("me")], policy)).toStrictEqual([]);
  });
});
