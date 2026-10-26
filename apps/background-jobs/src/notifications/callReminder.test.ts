import { describe, expect, it } from "@effect/vitest";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { vi } from "vitest";
import { CallReminderNotification } from "#notifications/callReminder";
import {
  CALL_CREATOR_ID,
  CALL_ID,
  callNotificationTestLayer,
  callRecord,
  type RunnableCallNotification,
} from "#testFixtures/calls";

vi.mock("#activity/signals/calls", async (importOriginal) =>
  (await import("#testFixtures/activitySignals")).withoutActivitySignals(await importOriginal()),
);

const notification = CallReminderNotification as unknown as RunnableCallNotification<{
  callId: string;
  declinedMemberIds: readonly string[];
  lastTimeLine?: string;
  recipientMemberId?: string;
}>;

const scheduledCall = callRecord({
  status: "scheduled",
  scheduledFor: new Date("2026-09-24T22:00:00.000Z"),
  timeZone: "America/Los_Angeles",
  participants: [{ memberId: "member-2" }],
});

describe("CallReminderNotification", () => {
  it.effect("reminds invited members and the organiser, even when the organiser acts", () =>
    Effect.gen(function* () {
      const members = yield* notification.membersToNotify(
        { callId: CALL_ID, declinedMemberIds: [] },
        { actorId: CALL_CREATOR_ID },
      );

      expect(members).toStrictEqual(["member-2", CALL_CREATOR_ID]);
    }).pipe(
      Effect.provide(
        callNotificationTestLayer({ call: { findUnique: () => Effect.succeed(scheduledCall) } }),
      ),
    ),
  );

  it.effect("leaves out members who declined", () =>
    Effect.gen(function* () {
      const members = yield* notification.membersToNotify(
        { callId: CALL_ID, declinedMemberIds: ["member-2"] },
        {},
      );

      expect(members).toStrictEqual([CALL_CREATOR_ID]);
    }).pipe(
      Effect.provide(
        callNotificationTestLayer({ call: { findUnique: () => Effect.succeed(scheduledCall) } }),
      ),
    ),
  );

  it.effect("names the conversation and the start time", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const prisma = {
      call: { findUnique: () => Effect.succeed(scheduledCall) },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      yield* notification.run({ callId: CALL_ID, declinedMemberIds: [] }, {});

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            subject: "Meeting in Pricing page starts in 10 minutes",
            body: "🚀Product · Thu, Sep 24, 3:00 PM PDT",
            deleteKeys: [NotificationKeys.call(CALL_ID)],
            readKeys: [NotificationKeys.call(CALL_ID)],
            data: expect.objectContaining({ workflow: "call-reminder" }),
          }),
        ]),
      });
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("skips a cancelled call", () => {
    const createManyAndReturn = vi.fn();
    const prisma = {
      call: { findUnique: () => Effect.succeed({ ...scheduledCall, status: "cancelled" }) },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      yield* notification.run({ callId: CALL_ID, declinedMemberIds: [] }, {});

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("names the call title with the conversation as the body line", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const prisma = {
      call: { findUnique: () => Effect.succeed({ ...scheduledCall, title: "Churn review" }) },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      yield* notification.run({ callId: CALL_ID, declinedMemberIds: [] }, {});

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            subject: "Churn review starts in 10 minutes",
            body: "Pricing page\n🚀Product · Thu, Sep 24, 3:00 PM PDT",
          }),
        ]),
      });
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("puts the last-time line under the start time", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const prisma = {
      call: { findUnique: () => Effect.succeed(scheduledCall) },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      yield* notification.run(
        {
          callId: CALL_ID,
          declinedMemberIds: [],
          lastTimeLine: "Last time: Ship the annual plan first",
        },
        {},
      );

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            body: "🚀Product · Thu, Sep 24, 3:00 PM PDT\nLast time: Ship the annual plan first",
          }),
        ]),
      });
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("keeps the conversation, the start time and the last-time line in order", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const prisma = {
      call: { findUnique: () => Effect.succeed({ ...scheduledCall, title: "Churn review" }) },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      yield* notification.run(
        {
          callId: CALL_ID,
          declinedMemberIds: [],
          lastTimeLine: "Last time: Ship the annual plan first",
        },
        {},
      );

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            body: "Pricing page\n🚀Product · Thu, Sep 24, 3:00 PM PDT\nLast time: Ship the annual plan first",
          }),
        ]),
      });
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });
});

const PARTNER_ID = "member-partner";

const pairCall = callRecord({
  teamId: null,
  postId: null,
  post: null,
  team: null,
  dmMemberAId: CALL_CREATOR_ID,
  dmMemberBId: PARTNER_ID,
  status: "scheduled",
  scheduledFor: new Date("2026-09-24T22:00:00.000Z"),
  timeZone: "America/Los_Angeles",
  title: null,
  participants: [{ memberId: PARTNER_ID }],
});

const pairPeople = [
  {
    id: CALL_CREATOR_ID,
    timeZone: "America/New_York",
    user: {
      name: "Ada Lovelace",
      firstName: "Ada",
      lastName: "Lovelace",
      image: null,
      imageTransformedAt: null,
    },
  },
  {
    id: PARTNER_ID,
    timeZone: null,
    user: {
      name: "Grace Hopper",
      firstName: "Grace",
      lastName: "Hopper",
      image: null,
      imageTransformedAt: null,
    },
  },
];

const pairPrisma = (call: object, createManyAndReturn = vi.fn(() => Effect.succeed([]))) => ({
  call: { findUnique: () => Effect.succeed(call), findFirst: () => Effect.succeed(call) },
  member: { findMany: () => Effect.succeed(pairPeople) },
  notification: { createManyAndReturn },
});

describe("CallReminderNotification for a call between two people", () => {
  it.effect("reminds the one person it is addressed to, and nobody outside the two", () =>
    Effect.gen(function* () {
      const remind = (recipientMemberId: string) =>
        notification.membersToNotify(
          { callId: CALL_ID, declinedMemberIds: [], recipientMemberId },
          {},
        );

      expect(yield* remind(PARTNER_ID)).toStrictEqual([PARTNER_ID]);
      expect(yield* remind(CALL_CREATOR_ID)).toStrictEqual([CALL_CREATOR_ID]);
      expect(yield* remind("member-outside")).toStrictEqual([]);
    }).pipe(Effect.provide(callNotificationTestLayer(pairPrisma(pairCall)))),
  );

  it.effect("names the other person, in the reader's own time zone, and opens their call", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));

    return Effect.gen(function* () {
      yield* notification.run(
        { callId: CALL_ID, declinedMemberIds: [], recipientMemberId: CALL_CREATOR_ID },
        {},
      );

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            memberId: CALL_CREATOR_ID,
            subject: "Your call with Grace Hopper starts in 10 minutes",
            body: "Thu, Sep 24, 6:00 PM EDT",
            deleteKeys: [NotificationKeys.call(CALL_ID)],
            readKeys: [NotificationKeys.call(CALL_ID), NotificationKeys.conversation(PARTNER_ID)],
            redirectUrl: expect.stringContaining(`/people/${PARTNER_ID}/call/${CALL_ID}`),
            data: expect.objectContaining({
              workflow: "call-reminder",
              callId: CALL_ID,
              partnerMemberId: PARTNER_ID,
            }),
          }),
        ]),
      });
    }).pipe(Effect.provide(callNotificationTestLayer(pairPrisma(pairCall, createManyAndReturn))));
  });

  it.effect("leads with the call's own name when it has one", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));

    return Effect.gen(function* () {
      yield* notification.run(
        { callId: CALL_ID, declinedMemberIds: [], recipientMemberId: CALL_CREATOR_ID },
        {},
      );

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            subject: "Launch check-in starts in 10 minutes",
            body: "With Grace Hopper · Thu, Sep 24, 6:00 PM EDT",
          }),
        ]),
      });
    }).pipe(
      Effect.provide(
        callNotificationTestLayer(
          pairPrisma({ ...pairCall, title: "Launch check-in" }, createManyAndReturn),
        ),
      ),
    );
  });

  it.effect("stays quiet for a cancelled call and without a named person", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));

    return Effect.gen(function* () {
      yield* notification
        .run({ callId: CALL_ID, declinedMemberIds: [], recipientMemberId: CALL_CREATOR_ID }, {})
        .pipe(
          Effect.provide(
            callNotificationTestLayer(
              pairPrisma({ ...pairCall, status: "cancelled" }, createManyAndReturn),
            ),
          ),
        );
      yield* notification
        .run({ callId: CALL_ID, declinedMemberIds: [] }, {})
        .pipe(Effect.provide(callNotificationTestLayer(pairPrisma(pairCall, createManyAndReturn))));

      expect(createManyAndReturn).not.toHaveBeenCalled();
    });
  });
});
