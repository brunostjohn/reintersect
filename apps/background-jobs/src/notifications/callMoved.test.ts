import { describe, expect, it } from "@effect/vitest";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { vi } from "vitest";
import { CallMovedNotification } from "#notifications/callMoved";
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

const notification = CallMovedNotification as unknown as RunnableCallNotification<{
  callId: string;
  movedByMemberId: string;
  previousScheduledForMs: number;
  scheduleSequence: number;
}>;

const movedCall = callRecord({
  status: "scheduled",
  scheduledFor: new Date("2026-09-25T22:00:00.000Z"),
  durationMinutes: 30,
  timeZone: "America/Los_Angeles",
  scheduleSequence: 1,
  participants: [{ memberId: "member-2" }, { memberId: "member-admin" }],
});

const payload = {
  callId: CALL_ID,
  movedByMemberId: "member-admin",
  previousScheduledForMs: Date.parse("2026-09-24T22:00:00.000Z"),
  scheduleSequence: 1,
};

const moverRecord = { user: { firstName: "Grace", image: null } };

describe("CallMovedNotification", () => {
  it.effect("tells the invitees and the organiser, but not whoever moved it", () =>
    Effect.gen(function* () {
      const members = yield* notification.membersToNotify(payload, { actorId: "member-admin" });

      expect(members).toStrictEqual(["member-2", CALL_CREATOR_ID]);
    }).pipe(
      Effect.provide(
        callNotificationTestLayer({ call: { findUnique: () => Effect.succeed(movedCall) } }),
      ),
    ),
  );

  it.effect("names the mover, the new time and the old one", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const prisma = {
      call: { findUnique: () => Effect.succeed({ ...movedCall, title: "Churn review" }) },
      member: { findUnique: () => Effect.succeed(moverRecord) },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      yield* notification.run(payload, { actorId: "member-admin" });

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            memberId: "member-2",
            subject: "Grace moved “Churn review” to Fri, Sep 25, 3:00 PM PDT",
            body: "Pricing page\nIt was Thu, Sep 24, 3:00 PM PDT.",
            deleteKeys: [NotificationKeys.call(CALL_ID)],
            readKeys: [NotificationKeys.call(CALL_ID)],
            data: expect.objectContaining({ workflow: "call-moved" }),
          }),
        ]),
      });
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("stays quiet once a later move has replaced this one", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const prisma = {
      call: { findUnique: () => Effect.succeed({ ...movedCall, scheduleSequence: 2 }) },
      member: { findUnique: () => Effect.succeed(moverRecord) },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      yield* notification.run(payload, { actorId: "member-admin" });

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });
});

const PARTNER_ID = "member-partner";

const movedPairCall = callRecord({
  teamId: null,
  postId: null,
  post: null,
  team: null,
  dmMemberAId: CALL_CREATOR_ID,
  dmMemberBId: PARTNER_ID,
  status: "scheduled",
  scheduledFor: new Date("2026-09-25T22:00:00.000Z"),
  timeZone: "America/Los_Angeles",
  title: null,
  scheduleSequence: 1,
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

const pairPayload = { ...payload, movedByMemberId: PARTNER_ID };

const pairPrisma = (call: object, createManyAndReturn = vi.fn(() => Effect.succeed([]))) => ({
  call: { findUnique: () => Effect.succeed(call), findFirst: () => Effect.succeed(call) },
  member: { findMany: () => Effect.succeed(pairPeople) },
  notification: { createManyAndReturn },
});

describe("CallMovedNotification for a call between two people", () => {
  it.effect("tells the person who did not move it, whichever of the two that is", () =>
    Effect.gen(function* () {
      const byPartner = yield* notification.membersToNotify(pairPayload, { actorId: PARTNER_ID });
      const byOrganiser = yield* notification.membersToNotify(
        { ...payload, movedByMemberId: CALL_CREATOR_ID },
        { actorId: CALL_CREATOR_ID },
      );

      expect(byPartner).toStrictEqual([CALL_CREATOR_ID]);
      expect(byOrganiser).toStrictEqual([PARTNER_ID]);
    }).pipe(Effect.provide(callNotificationTestLayer(pairPrisma(movedPairCall)))),
  );

  it.effect("names the mover and both times in the reader's own time zone", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));

    return Effect.gen(function* () {
      yield* notification.run(pairPayload, { actorId: PARTNER_ID });

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            memberId: CALL_CREATOR_ID,
            subject: "Grace moved your call to Fri, Sep 25, 6:00 PM EDT",
            body: "It was Thu, Sep 24, 6:00 PM EDT.",
            deleteKeys: [NotificationKeys.call(CALL_ID)],
            readKeys: [NotificationKeys.call(CALL_ID), NotificationKeys.conversation(PARTNER_ID)],
            redirectUrl: expect.stringContaining(`/people/${PARTNER_ID}/call/${CALL_ID}`),
            data: expect.objectContaining({
              workflow: "call-moved",
              partnerMemberId: PARTNER_ID,
              actor: { id: PARTNER_ID, firstName: "Grace", lastName: "Hopper" },
            }),
          }),
        ]),
      });
    }).pipe(
      Effect.provide(callNotificationTestLayer(pairPrisma(movedPairCall, createManyAndReturn))),
    );
  });

  it.effect("stays quiet once a later move has replaced this one", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));

    return Effect.gen(function* () {
      yield* notification.run(pairPayload, { actorId: PARTNER_ID });

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        callNotificationTestLayer(
          pairPrisma({ ...movedPairCall, scheduleSequence: 2 }, createManyAndReturn),
        ),
      ),
    );
  });
});
