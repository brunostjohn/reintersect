import type { StagedCall } from "./callTypes";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Clock, Effect, Exit, Layer } from "effect";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";
import { CircleAgentCallCreatorLive } from "./callCreator";
import { AgentCallNotScheduledError } from "./callTypes";
import { scheduleCircleCall } from "./callWrite";

const TEST_TIMEOUT = { timeout: 30_000 };

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

const AUSTIN = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };

const CIRCLE = { id: ALL_HANDS_TEAM_ID, slug: "all-hands" };

const TURN = { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID };

const testLayer = CircleAgentCallCreatorLive.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      BackgroundJobsTestLayer,
      NotificationsTestLayer,
    ),
  ),
);

const stagedCall = (scheduledFor: number): StagedCall => ({
  callId: createId(),
  title: "Retry budget review",
  scheduledFor,
  durationMinutes: 30,
  timeZone: "Europe/Dublin",
  invitees: [{ participantId: createId(), memberId: FABIA_MEMBER_ID }],
  inviteEmails: ["lena.brandt@northwind-freight.example"],
});

describe("scheduleCircleCall", () => {
  it.live(
    "schedules the call as the member through the dashboard's server path",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const notifications = yield* NotificationsTest;
        const posthog = yield* PosthogTest;

        const call = stagedCall((yield* Clock.currentTimeMillis) + TWO_HOURS_MS);

        const url = yield* scheduleCircleCall({ turn: TURN, member: AUSTIN, circle: CIRCLE, call });

        const row = yield* db.call.findUniqueOrThrow({
          where: { id: call.callId },
          include: { participants: true, invites: true },
        });
        const scheduled = yield* jobs.getScheduledJobs;
        const captured = yield* posthog.getCapturedEvents;

        expect(url).toContain(
          `/conversation/${ALL_HANDS_LAUNCH_RETRO_POST_ID}/call/${call.callId}`,
        );
        expect(row).toMatchObject({
          createdById: AUSTIN_MEMBER_ID,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          status: "scheduled",
          title: "Retry budget review",
          durationMinutes: 30,
          timeZone: "Europe/Dublin",
        });
        expect(row.shareToken).not.toBe(call.callId);
        expect(row.participants.map(({ memberId }) => memberId)).toEqual([FABIA_MEMBER_ID]);
        expect(row.invites).toEqual([
          expect.objectContaining({
            email: "lena.brandt@northwind-freight.example",
            invitedById: AUSTIN_MEMBER_ID,
          }),
        ]);
        expect(scheduled.map(({ jobId }) => jobId).sort()).toEqual([
          "send-call-invite-email",
          "send-call-reminder",
        ]);
        expect(yield* notifications.getScheduledNotifications).toEqual([
          expect.objectContaining({
            id: "call-scheduled",
            payload: { callId: call.callId, invitedMemberIds: [FABIA_MEMBER_ID] },
            actorId: AUSTIN_MEMBER_ID,
          }),
        ]);
        expect(captured).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "call_scheduled",
              properties: expect.objectContaining({ call_id: call.callId, source: "agent" }),
            }),
          ]),
        );
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.live(
    "creates nothing twice when the turn is replayed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const call = stagedCall((yield* Clock.currentTimeMillis) + TWO_HOURS_MS);
        const options = { turn: TURN, member: AUSTIN, circle: CIRCLE, call };

        yield* scheduleCircleCall(options);
        yield* scheduleCircleCall(options);

        expect(yield* db.call.count({ where: { id: call.callId } })).toBe(1);
        expect(yield* db.callInvite.count({ where: { callId: call.callId } })).toBe(1);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.live(
    "fails without creating a call when the time has already passed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const call = stagedCall((yield* Clock.currentTimeMillis) - TWO_HOURS_MS);

        const exit = yield* scheduleCircleCall({
          turn: TURN,
          member: AUSTIN,
          circle: CIRCLE,
          call,
        }).pipe(Effect.exit);

        expect(exit).toStrictEqual(
          Exit.fail(
            new AgentCallNotScheduledError({
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              callId: call.callId,
            }),
          ),
        );
        expect(yield* db.call.count({ where: { id: call.callId } })).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});
