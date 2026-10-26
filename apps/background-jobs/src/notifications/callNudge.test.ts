import { describe, expect, it } from "@effect/vitest";
import { NotificationKeys } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect } from "effect";
import { vi } from "vitest";
import { CallNudgeNotification } from "#notifications/callNudge";
import {
  CALL_CREATOR_ID,
  CALL_ID,
  CALL_POST_ID,
  CALL_TEAM_ID,
  callNotificationTestLayer,
  callRecord,
  type RunnableCallNotification,
} from "#testFixtures/calls";

vi.mock("#activity/signals/calls", async (importOriginal) =>
  (await import("#testFixtures/activitySignals")).withoutActivitySignals(await importOriginal()),
);

interface CallNudgeTestPayload {
  callId: string;
  memberId: string;
  reason: "topic" | "asked";
  entity: string | null;
  quote: string | null;
  askedByMemberId: string | null;
  whileAway: boolean;
}

const notification =
  CallNudgeNotification as unknown as RunnableCallNotification<CallNudgeTestPayload>;

const NADIA = "member-nadia";

const TOPIC: CallNudgeTestPayload = {
  callId: CALL_ID,
  memberId: NADIA,
  reason: "topic",
  entity: "pricing page",
  quote: "Can we look at the pricing page again before Friday?",
  askedByMemberId: null,
  whileAway: false,
};

const ASKED: CallNudgeTestPayload = {
  ...TOPIC,
  reason: "asked",
  entity: null,
  quote: null,
  askedByMemberId: "member-grace",
};

const CREATED_AT = new Date("2026-09-27T10:00:00.000Z");

const committedRows = ({ data }: { data: Record<string, unknown>[] }) =>
  Effect.succeed(
    data.map((row, index) => ({
      ...row,
      id: `notification-${index}`,
      richSubject: null,
      richBody: null,
      isRead: false,
      isArchived: false,
      isSnoozed: false,
      deliveredAt: [],
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    })),
  );

interface NudgePrismaOptions {
  readonly eligible?: boolean;
  readonly present?: boolean;
  readonly status?: string;
  readonly createManyAndReturn?: (options: {
    data: Record<string, unknown>[];
  }) => Effect.Effect<unknown[]>;
}

const nudgePrisma = ({
  eligible = true,
  present = false,
  status = "live",
  createManyAndReturn = () => Effect.succeed([]),
}: NudgePrismaOptions = {}) => ({
  teamMember: {
    findFirst: vi.fn(() => Effect.succeed(eligible ? { memberId: NADIA } : null)),
  },
  callParticipant: {
    findFirst: vi.fn(() => Effect.succeed(present ? { id: "participant-nadia" } : null)),
  },
  call: { findUnique: () => Effect.succeed(callRecord({ status })) },
  member: {
    findUnique: ({ where }: { where: { id: string } }) =>
      Effect.succeed(
        where.id === "member-grace"
          ? { id: "member-grace", userId: "user-grace", user: { firstName: "Grace", image: null } }
          : { id: where.id, userId: `user-${where.id}`, user: { firstName: "Ada", image: null } },
      ),
    findMany: () =>
      Effect.succeed([
        {
          id: NADIA,
          userId: "user-nadia",
          organizationId: "org-1",
          user: { id: "user-nadia", userWebPushSubscriptions: [] },
        },
      ]),
  },
  notification: { createManyAndReturn: vi.fn(createManyAndReturn) },
});

const nudgeEvents = PosthogTest.pipe(
  Effect.flatMap((posthog) => posthog.getCapturedEvents),
  Effect.map((events) => events.filter(({ event }) => event === "call_nudge_sent")),
);

describe("CallNudgeNotification", () => {
  it.effect("notifies the one member the nudge is for while they are not in the call", () => {
    const prisma = nudgePrisma();

    return Effect.gen(function* () {
      expect(yield* notification.membersToNotify(TOPIC, {})).toStrictEqual([NADIA]);
      expect(prisma.teamMember.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            memberId: NADIA,
            team: { calls: { some: { id: CALL_ID, status: "live" } } },
          }),
        }),
      );
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("skips a member who is already present in the call at send time", () =>
    Effect.gen(function* () {
      expect(yield* notification.membersToNotify(TOPIC, {})).toStrictEqual([]);
    }).pipe(Effect.provide(callNotificationTestLayer(nudgePrisma({ present: true })))),
  );

  it.effect("still reaches a member who stepped out while their seat is held", () => {
    const prisma = nudgePrisma({ present: true });

    return Effect.gen(function* () {
      expect(yield* notification.membersToNotify({ ...TOPIC, whileAway: true }, {})).toStrictEqual([
        NADIA,
      ]);
      expect(prisma.callParticipant.findFirst).not.toHaveBeenCalled();
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("skips a member who left the circle or a call that is no longer live", () =>
    Effect.gen(function* () {
      expect(yield* notification.membersToNotify(TOPIC, {})).toStrictEqual([]);
    }).pipe(Effect.provide(callNotificationTestLayer(nudgePrisma({ eligible: false })))),
  );

  it.effect("names the topic, quotes the room and opens the call", () => {
    const prisma = nudgePrisma();

    return Effect.gen(function* () {
      yield* notification.run(TOPIC, {});

      expect(prisma.notification.createManyAndReturn).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            memberId: NADIA,
            notificationType: "call-nudge",
            subject: "The pricing page just came up in the call",
            body: "Can we look at the pricing page again before Friday?",
            deleteKeys: [
              NotificationKeys.team(CALL_TEAM_ID),
              NotificationKeys.post(CALL_POST_ID),
              NotificationKeys.call(CALL_ID),
            ],
            readKeys: [NotificationKeys.call(CALL_ID)],
            redirectUrl: expect.stringMatching(
              new RegExp(`/circles/product/conversation/${CALL_POST_ID}/call/${CALL_ID}$`),
            ),
            data: expect.objectContaining({ workflow: "call-nudge", reason: "topic" }),
          }),
        ],
      });
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("names the member who asked and falls back to the conversation title", () => {
    const prisma = nudgePrisma();

    return Effect.gen(function* () {
      yield* notification.run(ASKED, { actorId: "member-grace" });

      expect(prisma.notification.createManyAndReturn).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            subject: "Grace asked you to join the call",
            body: "Pricing page",
          }),
        ],
      });
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("skips a call that ended before the nudge went out", () => {
    const prisma = nudgePrisma({ status: "ended" });

    return Effect.gen(function* () {
      yield* notification.run(TOPIC, {});

      expect(prisma.notification.createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("captures the sent nudge once, for the member who asked", () =>
    Effect.gen(function* () {
      yield* notification.run(ASKED, { actorId: "member-grace" });

      const events = yield* nudgeEvents;

      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        $insert_id: `nudge-${CALL_ID}-${NADIA}`,
        call_id: CALL_ID,
        reason: "asked",
      });
      expect(events[0]?.distinctId).toBe("user-grace");
    }).pipe(
      Effect.provide(
        callNotificationTestLayer(nudgePrisma({ createManyAndReturn: committedRows })),
      ),
    ),
  );

  it.effect("captures a topic nudge for the call's creator", () =>
    Effect.gen(function* () {
      yield* notification.run(TOPIC, {});

      const events = yield* nudgeEvents;

      expect(events.map(({ properties }) => properties?.reason)).toStrictEqual(["topic"]);
      expect(events[0]?.distinctId).toBe(`user-${CALL_CREATOR_ID}`);
    }).pipe(
      Effect.provide(
        callNotificationTestLayer(nudgePrisma({ createManyAndReturn: committedRows })),
      ),
    ),
  );
});
