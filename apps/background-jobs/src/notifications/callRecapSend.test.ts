import { describe, expect, it } from "@effect/vitest";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { vi } from "vitest";
import { CallRecapSendNotification } from "#notifications/callRecapSend";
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

const notification = CallRecapSendNotification as unknown as RunnableCallNotification<{
  callId: string;
}>;

const READY_CALL = callRecord({
  status: "ended",
  processingStatus: "ready",
  summary: { headline: "Ship the annual plan first" },
});

const guest = (email: string, guestName: string | null) => ({
  email,
  participants: guestName === null ? [] : [{ guestName }],
});

const recapSendLayer = (guests: ReadonlyArray<ReturnType<typeof guest>>) => {
  const createManyAndReturn = vi.fn(() => Effect.succeed([]));

  return {
    createManyAndReturn,
    layer: callNotificationTestLayer({
      teamMember: { findMany: () => Effect.succeed([{ memberId: CALL_CREATOR_ID }]) },
      call: { findUnique: () => Effect.succeed(READY_CALL) },
      callInvite: { findMany: () => Effect.succeed(guests) },
      notification: { createManyAndReturn },
    }),
  };
};

describe("CallRecapSendNotification", () => {
  it.effect("asks only the organiser, and only while they are still in the circle", () => {
    const findMany = vi.fn(() => Effect.succeed([{ memberId: CALL_CREATOR_ID }]));

    return Effect.gen(function* () {
      const members = yield* notification.membersToNotify({ callId: CALL_ID }, {});

      expect(members).toStrictEqual([CALL_CREATOR_ID]);
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            memberId: { in: [CALL_CREATOR_ID] },
            teamId: CALL_TEAM_ID,
          }),
        }),
      );
    }).pipe(
      Effect.provide(
        callNotificationTestLayer({
          call: { findUnique: () => Effect.succeed(READY_CALL) },
          teamMember: { findMany },
        }),
      ),
    );
  });

  it.effect("names the first guest, counts the rest and opens the recap's send dialog", () => {
    const { createManyAndReturn, layer } = recapSendLayer([
      guest("alex@northwind.test", "Alex Chen"),
      guest("sam@northwind.test", "Sam"),
    ]);

    return Effect.gen(function* () {
      yield* notification.run({ callId: CALL_ID }, {});

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            subject: "Recap ready. Send it to Alex Chen and 1 other?",
            body: "Pricing page",
            deleteKeys: [
              NotificationKeys.team(CALL_TEAM_ID),
              NotificationKeys.post(CALL_POST_ID),
              NotificationKeys.call(CALL_ID),
            ],
            readKeys: [NotificationKeys.post(CALL_POST_ID)],
            data: expect.objectContaining({ workflow: "call-recap-send" }),
            redirectUrl: expect.stringMatching(
              new RegExp(
                `/circles/product/conversation/${CALL_POST_ID}/call/${CALL_ID}/summary\\?source=notification&send=guests$`,
              ),
            ),
          }),
        ],
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("falls back to the email for a guest who left no name", () => {
    const { createManyAndReturn, layer } = recapSendLayer([guest("sam@northwind.test", null)]);

    return Effect.gen(function* () {
      yield* notification.run({ callId: CALL_ID }, {});

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: [expect.objectContaining({ subject: "Recap ready. Send it to sam@northwind.test?" })],
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("stays quiet once every guest who joined has the recap", () => {
    const { createManyAndReturn, layer } = recapSendLayer([]);

    return Effect.gen(function* () {
      yield* notification.run({ callId: CALL_ID }, {});

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });
});
