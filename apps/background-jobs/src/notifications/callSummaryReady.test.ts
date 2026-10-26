import { describe, expect, it } from "@effect/vitest";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { CallSummaryReadyNotification } from "#notifications/callSummaryReady";
import { NotificationRelevanceScheduling } from "#notifications/relevance";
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

const extras = vi.hoisted(() => ({ enabled: true }));

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    logMemoryExtrasOff: () => EffectModule.void,
    memoryExtrasEnabled: () => EffectModule.succeed(extras.enabled),
    memoryExtrasOn: () => EffectModule.succeed(extras.enabled),
  };
});

const notification = CallSummaryReadyNotification as unknown as RunnableCallNotification<{
  callId: string;
}>;

describe("CallSummaryReadyNotification", () => {
  it.effect("notifies every conversation follower, including whoever ended the call", () =>
    Effect.gen(function* () {
      const members = yield* notification.membersToNotify(
        { callId: CALL_ID },
        { actorId: CALL_CREATOR_ID },
      );

      expect(members).toStrictEqual([CALL_CREATOR_ID, "member-2"]);
    }).pipe(
      Effect.provide(
        callNotificationTestLayer({
          call: { findFirst: () => Effect.succeed(null) },
          teamMember: {
            findMany: () =>
              Effect.succeed([{ memberId: CALL_CREATOR_ID }, { memberId: "member-2" }]),
          },
        }),
      ),
    ),
  );

  it.effect(
    "leaves out the organiser when they are asked to send the recap to guests instead",
    () => {
      const findFirst = vi.fn(() => Effect.succeed({ createdById: CALL_CREATOR_ID }));

      return Effect.gen(function* () {
        const members = yield* notification.membersToNotify({ callId: CALL_ID }, {});

        expect(members).toStrictEqual(["member-2"]);
        expect(findFirst).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              id: CALL_ID,
              processingStatus: "ready",
              organization: { callRecapEmailsToGuests: false },
              invites: { some: expect.objectContaining({ recapSentAt: null }) },
            }),
          }),
        );
      }).pipe(
        Effect.provide(
          callNotificationTestLayer({
            call: { findFirst },
            teamMember: {
              findMany: () =>
                Effect.succeed([{ memberId: CALL_CREATOR_ID }, { memberId: "member-2" }]),
            },
          }),
        ),
      );
    },
  );

  it.effect("uses the summary headline as the body", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const prisma = {
      teamMember: { findMany: () => Effect.succeed([{ memberId: "member-2" }]) },
      call: {
        findFirst: () => Effect.succeed(null),
        findUnique: () =>
          Effect.succeed(
            callRecord({ status: "ended", summary: { headline: "Ship the annual plan first" } }),
          ),
      },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      yield* notification.run({ callId: CALL_ID }, {});

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            subject: "The summary of the meeting in Pricing page is ready",
            body: "Ship the annual plan first",
            deleteKeys: [
              NotificationKeys.team(CALL_TEAM_ID),
              NotificationKeys.post(CALL_POST_ID),
              NotificationKeys.call(CALL_ID),
            ],
            readKeys: [NotificationKeys.post(CALL_POST_ID)],
            data: expect.objectContaining({ workflow: "call-summary-ready" }),
          }),
        ],
      });
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("names the call title and puts the conversation above the headline", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const prisma = {
      teamMember: { findMany: () => Effect.succeed([{ memberId: "member-2" }]) },
      call: {
        findFirst: () => Effect.succeed(null),
        findUnique: () =>
          Effect.succeed(
            callRecord({
              status: "ended",
              title: "Churn review",
              summary: { headline: "Ship the annual plan first" },
            }),
          ),
      },
      notification: { createManyAndReturn },
    };

    return Effect.gen(function* () {
      yield* notification.run({ callId: CALL_ID }, {});

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            subject: "The summary of “Churn review” is ready",
            body: "Pricing page\nShip the annual plan first",
          }),
        ],
      });
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect.each([
    { enabled: true, scheduled: [{ notificationIds: ["notification-1"], postId: CALL_POST_ID }] },
    { enabled: false, scheduled: [] },
  ])(
    "scores the new rows for relevance on the call's conversation (extras $enabled)",
    ({ enabled, scheduled }) => {
      const schedule = vi.fn(() => Effect.void);
      const prisma = {
        teamMember: { findMany: () => Effect.succeed([{ memberId: "member-2" }]) },
        call: {
          findFirst: () => Effect.succeed(null),
          findUnique: () =>
            Effect.succeed(
              callRecord({ status: "ended", summary: { headline: "Ship the annual plan first" } }),
            ),
        },
        teamMessageBoardPost: { findUnique: () => Effect.succeed({ team: { orgId: "org-1" } }) },
        notification: {
          createManyAndReturn: () =>
            Effect.succeed([
              {
                id: "notification-1",
                memberId: "member-unalerted",
                notificationType: "call-summary-ready",
                createdAt: new Date("2026-09-24T22:00:00.000Z"),
              },
            ]),
        },
      };

      extras.enabled = enabled;

      return Effect.gen(function* () {
        yield* notification.run({ callId: CALL_ID }, {});

        expect(schedule.mock.calls).toStrictEqual(
          scheduled.map((options) => [{ ...options, replyIds: [] }]),
        );
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            callNotificationTestLayer(prisma),
            Layer.succeed(NotificationRelevanceScheduling, { schedule }),
          ),
        ),
      );
    },
  );
});
