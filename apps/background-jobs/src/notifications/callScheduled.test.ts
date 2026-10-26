import { describe, expect, it } from "@effect/vitest";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { vi } from "vitest";
import { CallScheduledNotification } from "#notifications/callScheduled";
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

const notification = CallScheduledNotification as unknown as RunnableCallNotification<{
  callId: string;
  invitedMemberIds?: string[];
}>;

const scheduledCall = callRecord({
  status: "scheduled",
  scheduledFor: new Date("2026-09-24T22:00:00.000Z"),
  durationMinutes: 30,
  timeZone: "America/Los_Angeles",
  note: "Bring the churn numbers.",
  participants: [{ memberId: CALL_CREATOR_ID }, { memberId: "member-2" }, { memberId: "member-3" }],
});

describe("CallScheduledNotification", () => {
  it.effect("notifies invited members except the organiser and the actor", () =>
    Effect.gen(function* () {
      const members = yield* notification.membersToNotify(
        { callId: CALL_ID },
        { actorId: "member-3" },
      );

      expect(members).toStrictEqual(["member-2"]);
    }).pipe(
      Effect.provide(
        callNotificationTestLayer({ call: { findUnique: () => Effect.succeed(scheduledCall) } }),
      ),
    ),
  );

  it.effect("narrows to the newly invited members when the payload names them", () =>
    Effect.gen(function* () {
      const members = yield* notification.membersToNotify(
        { callId: CALL_ID, invitedMemberIds: ["member-3"] },
        { actorId: "member-2" },
      );

      expect(members).toStrictEqual(["member-3"]);
    }).pipe(
      Effect.provide(
        callNotificationTestLayer({ call: { findUnique: () => Effect.succeed(scheduledCall) } }),
      ),
    ),
  );

  it.effect("renders the start time in the organiser's zone with the note", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const prisma = {
      call: { findUnique: () => Effect.succeed(scheduledCall) },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      yield* notification.run({ callId: CALL_ID }, { actorId: CALL_CREATOR_ID });

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({ memberId: "member-2" }),
          expect.objectContaining({
            memberId: "member-3",
            subject: "Ada scheduled a meeting for Thu, Sep 24, 3:00 PM PDT",
            body: "Pricing page\nBring the churn numbers.",
            deleteKeys: [NotificationKeys.call(CALL_ID)],
            readKeys: [NotificationKeys.call(CALL_ID)],
            data: expect.objectContaining({ workflow: "call-scheduled" }),
          }),
        ],
      });
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("leads with the call's own title when it has one", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const prisma = {
      call: {
        findUnique: () => Effect.succeed({ ...scheduledCall, title: "Churn review", note: null }),
      },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      yield* notification.run({ callId: CALL_ID }, { actorId: CALL_CREATOR_ID });

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            subject: "Ada scheduled “Churn review” for Thu, Sep 24, 3:00 PM PDT",
            body: "Pricing page",
          }),
        ]),
      });
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });
});
