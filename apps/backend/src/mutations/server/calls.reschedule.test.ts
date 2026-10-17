import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest, NotificationsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Clock, Effect, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { callServerMutators } from "#mutations/server/calls";

const austinCtx = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const HOUR_MS = 60 * 60 * 1000;

const createScheduledCall = (callId: string, scheduledFor: number) =>
  runMutator(callServerMutators.create, {
    args: {
      callId,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      mode: "scheduled",
      scheduledFor,
      invitees: [{ participantId: createId(), memberId: FABIA_MEMBER_ID }],
      inviteEmails: ["guest@example.com", "pending@example.com"],
    },
    ctx: austinCtx,
  });

describe("[zero.server] calls.reschedule", () => {
  it.live(
    "emails sent guests, re-arms the reminder, notifies invitees and records the move",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const notifications = yield* NotificationsTest;
        const posthog = yield* PosthogTest;

        const callId = createId();
        const scheduledFor = (yield* Clock.currentTimeMillis) + 2 * HOUR_MS;
        const movedTo = scheduledFor + 24 * HOUR_MS;

        yield* createScheduledCall(callId, scheduledFor);
        yield* db.callInvite.updateMany({
          where: { callId, email: "guest@example.com" },
          data: { sentAt: new Date(0), tokenHash: createId() },
        });
        const sent = yield* db.callInvite.findFirstOrThrow({
          where: { callId, email: "guest@example.com" },
        });
        const beforeJobs = (yield* jobs.getScheduledJobs).length;
        const beforeNotifications = (yield* notifications.getScheduledNotifications).length;

        const eventId = createUlid(Date.now());
        const result = yield* runMutator(callServerMutators.reschedule, {
          args: { callId, eventId, scheduledFor: movedTo },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({ where: { id: eventId } }),
        ).toMatchObject({
          kind: "callMoved",
          callId,
          actorMemberId: AUSTIN_MEMBER_ID,
          callScheduledFor: new Date(movedTo),
        });

        const move = {
          movedByMemberId: AUSTIN_MEMBER_ID,
          previousScheduledForMs: scheduledFor,
          scheduleSequence: 1,
        };
        const scheduled = (yield* jobs.getScheduledJobs).slice(beforeJobs);

        expect(scheduled).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              jobId: "send-call-invite-email",
              payload: { callInviteId: sent.id, kind: "moved", move },
              idempotencyKey: `invite-email:${sent.id}:moved:1`,
            }),
            expect.objectContaining({
              jobId: "send-call-reminder",
              payload: { callId, scheduledForMs: movedTo },
              options: expect.objectContaining({
                deduplication: { id: `reminder:${callId}:${movedTo}` },
              }),
            }),
          ]),
        );
        expect(scheduled.filter(({ jobId }) => jobId === "send-call-invite-email")).toHaveLength(1);
        expect((yield* notifications.getScheduledNotifications).slice(beforeNotifications)).toEqual(
          [
            expect.objectContaining({
              id: "call-moved",
              payload: { callId, ...move },
              actorId: AUSTIN_MEMBER_ID,
              idempotencyKey: `${callId}:moved:1`,
            }),
          ],
        );
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "call_rescheduled",
              properties: expect.objectContaining({
                call_id: callId,
                lead_minutes: 26 * 60,
                shift_minutes: 24 * 60,
                duration_changed: false,
              }),
            }),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "defers nothing when the time and length stay the same",
    Effect.fn(
      function* () {
        const jobs = yield* BackgroundJobsTest;
        const notifications = yield* NotificationsTest;

        const callId = createId();
        const scheduledFor = (yield* Clock.currentTimeMillis) + 2 * HOUR_MS;

        yield* createScheduledCall(callId, scheduledFor);
        const beforeJobs = (yield* jobs.getScheduledJobs).length;
        const beforeNotifications = (yield* notifications.getScheduledNotifications).length;

        yield* runMutator(callServerMutators.reschedule, {
          args: { callId, eventId: createUlid(Date.now()), scheduledFor },
          ctx: austinCtx,
        });

        expect((yield* jobs.getScheduledJobs).slice(beforeJobs)).toEqual([]);
        expect((yield* notifications.getScheduledNotifications).slice(beforeNotifications)).toEqual(
          [],
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
