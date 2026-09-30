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
