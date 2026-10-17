import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest, NotificationsTest } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { CallNotScheduledError, scheduleDmCall } from "@reintersect/zero/mutations";
import { Clock, Effect, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { callServerMutators } from "#mutations/server/calls";
import { callDmServerMutators } from "#mutations/server/calls.dm";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const austinCtx = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };

const HOUR_MS = 60 * 60 * 1000;

const planCall = Effect.fn("test.planCall")(function* (scheduledFor: number) {
  const callId = createId();

  yield* runMutator(scheduleDmCall, {
    args: {
      callId,
      partnerMemberId: FABIA_MEMBER_ID,
      callerParticipantId: createId(),
      partnerParticipantId: createId(),
      messageId: createId(),
      conversationId: createId(),
      reverseConversationId: createId(),
      shareToken: createId(),
      scheduledFor,
      durationMinutes: 30,
      timeZone: "Europe/Dublin",
    },
    ctx: brunoCtx,
  });

  return callId;
});

const ringCall = Effect.fn("test.ringCall")(function* () {
  const callId = createId();

  yield* runMutator(callDmServerMutators.startDm, {
    args: {
      callId,
      partnerMemberId: FABIA_MEMBER_ID,
      callerParticipantId: createId(),
      partnerParticipantId: createId(),
      messageId: createId(),
      conversationId: createId(),
      reverseConversationId: createId(),
    },
    ctx: brunoCtx,
  });

  return callId;
});

describe("[zero.server] a planned call between two people", () => {
  it.live(
    "is moved by the person who did not plan it: the reminder is re-armed and the other person is told",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const notifications = yield* NotificationsTest;
        const posthog = yield* PosthogTest;

        const scheduledFor = (yield* Clock.currentTimeMillis) + 2 * HOUR_MS;
        const movedTo = scheduledFor + 24 * HOUR_MS;
        const callId = yield* planCall(scheduledFor);
        const beforeJobs = (yield* jobs.getScheduledJobs).length;
        const beforeNotifications = (yield* notifications.getScheduledNotifications).length;

        const result = yield* runMutator(callServerMutators.reschedule, {
          args: { callId, eventId: createUlid(Date.now()), scheduledFor: movedTo },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          status: "scheduled",
          scheduledFor: new Date(movedTo),
          scheduleSequence: 1,
        });
        const scheduled = (yield* jobs.getScheduledJobs).slice(beforeJobs);

        expect(scheduled).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              jobId: "send-call-reminder",
              payload: { callId, scheduledForMs: movedTo },
            }),
          ]),
        );
        expect(scheduled.filter(({ jobId }) => jobId === "send-call-invite-email")).toEqual([]);
        expect((yield* notifications.getScheduledNotifications).slice(beforeNotifications)).toEqual(
          [
            expect.objectContaining({
              id: "call-moved",
              payload: {
                callId,
                movedByMemberId: FABIA_MEMBER_ID,
                previousScheduledForMs: scheduledFor,
                scheduleSequence: 1,
              },
              actorId: FABIA_MEMBER_ID,
            }),
          ],
        );
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "call_rescheduled",
              properties: expect.objectContaining({ call_id: callId, shift_minutes: 24 * 60 }),
            }),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "is cancelled by either person, and its reminders are removed",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        const scheduledFor = (yield* Clock.currentTimeMillis) + 2 * HOUR_MS;
        const byPartner = yield* planCall(scheduledFor);
        const byOrganiser = yield* planCall(scheduledFor);

        const results = yield* Effect.all([
          callServerMutators.cancel
            .effect({ args: { callId: byPartner }, ctx: fabiaCtx })
            .pipe(Effect.exit),
          callServerMutators.cancel
            .effect({ args: { callId: byOrganiser }, ctx: brunoCtx })
            .pipe(Effect.exit),
        ]);

        expect(results).toStrictEqual([Exit.succeed(undefined), Exit.succeed(undefined)]);
        expect(
          yield* db.call.findMany({
            where: { id: { in: [byPartner, byOrganiser] } },
            select: { status: true },
          }),
        ).toStrictEqual([{ status: "cancelled" }, { status: "cancelled" }]);
        expect(yield* jobs.getScheduledJobs).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              jobId: "remove-notifications",
              payload: { deleteKey: `call::${byPartner}` },
            }),
            expect.objectContaining({
              jobId: "remove-notifications",
              payload: { deleteKey: `call::${byOrganiser}` },
            }),
          ]),
        );
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "call_cancelled",
              properties: expect.objectContaining({ call_id: byPartner }),
            }),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "cannot be moved or cancelled by someone outside the two",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const notifications = yield* NotificationsTest;

        const scheduledFor = (yield* Clock.currentTimeMillis) + 2 * HOUR_MS;
        const callId = yield* planCall(scheduledFor);
        const beforeJobs = (yield* jobs.getScheduledJobs).length;
        const beforeNotifications = (yield* notifications.getScheduledNotifications).length;

        const moved = yield* runMutator(callServerMutators.reschedule, {
          args: { callId, eventId: createUlid(Date.now()), scheduledFor: scheduledFor + HOUR_MS },
          ctx: austinCtx,
        }).pipe(Effect.exit);
        const cancelled = yield* callServerMutators.cancel
          .effect({ args: { callId }, ctx: austinCtx })
          .pipe(Effect.exit);

        expect(Exit.isFailure(moved)).toBe(true);
        expect(Exit.isFailure(cancelled)).toBe(true);
        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          status: "scheduled",
          scheduledFor: new Date(scheduledFor),
          scheduleSequence: 0,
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

  it.live(
    "leaves a ringing call alone when someone tries to cancel it this way",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const callId = yield* ringCall();

        const result = yield* callServerMutators.cancel
          .effect({ args: { callId }, ctx: brunoCtx })
          .pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new CallNotScheduledError({ callId })));
        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          status: "scheduled",
          scheduledFor: null,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "is renamed by either person and answered by the one who was invited",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const scheduledFor = (yield* Clock.currentTimeMillis) + 2 * HOUR_MS;
        const callId = yield* planCall(scheduledFor);

        const renamed = yield* runMutator(callServerMutators.rename, {
          args: { callId, title: "Launch check-in" },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const answered = yield* runMutator(callServerMutators.rsvp, {
          args: { callId, response: "maybe" },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const byOrganiser = yield* runMutator(callServerMutators.rsvp, {
          args: { callId, response: "going" },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const byOutsider = yield* runMutator(callServerMutators.rename, {
          args: { callId, title: "Mine now" },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        const call = yield* db.call.findUniqueOrThrow({
          where: { id: callId },
          include: { participants: { where: { memberId: FABIA_MEMBER_ID } } },
        });

        expect(renamed).toStrictEqual(Exit.succeed(undefined));
        expect(answered).toStrictEqual(Exit.succeed(undefined));
        expect(Exit.isFailure(byOrganiser)).toBe(true);
        expect(Exit.isFailure(byOutsider)).toBe(true);
        expect(call.title).toBe("Launch check-in");
        expect(call.participants).toMatchObject([{ rsvp: "maybe", rsvpSource: "app" }]);
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "call_renamed",
              properties: expect.objectContaining({ call_id: callId }),
            }),
            expect.objectContaining({
              event: "call_rsvp_recorded",
              properties: expect.objectContaining({
                call_id: callId,
                participant_kind: "member",
                response: "maybe",
                source: "app",
              }),
            }),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
