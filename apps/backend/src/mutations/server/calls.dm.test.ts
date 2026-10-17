import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest, NotificationsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { DM_CALL_RING_MS } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { callDmServerMutators } from "#mutations/server/calls.dm";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const startDm = (callId: string) =>
  runMutator(callDmServerMutators.startDm, {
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

describe("[zero.server] calls.startDm", () => {
  it.live(
    "rotates the share token, arms the ring timeout, rings the callee and records the start",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const notifications = yield* NotificationsTest;
        const posthog = yield* PosthogTest;

        const callId = createId();

        yield* startDm(callId);

        const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        expect(call.shareToken).not.toBe(callId);
        expect(yield* jobs.getScheduledJobs).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              jobId: "settle-dm-call",
              payload: { callId, trigger: "timeout" },
              idempotencyKey: `dm-call-settle:${callId}:timeout`,
              options: expect.objectContaining({ delay: DM_CALL_RING_MS }),
            }),
          ]),
        );
        expect(yield* notifications.getScheduledNotifications).toEqual([
          expect.objectContaining({
            id: "call-ringing",
            payload: { callId },
            actorId: BRUNO_MEMBER_ID,
            idempotencyKey: `call-ringing:${callId}`,
          }),
        ]);
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "dm_call_started",
              properties: expect.objectContaining({ call_id: callId }),
            }),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "defers nothing when it hands back the pair's open call",
    Effect.fn(
      function* () {
        const jobs = yield* BackgroundJobsTest;
        const notifications = yield* NotificationsTest;

        yield* startDm(createId());
        const beforeJobs = (yield* jobs.getScheduledJobs).length;
        const beforeNotifications = (yield* notifications.getScheduledNotifications).length;

        yield* startDm(createId());

        expect((yield* jobs.getScheduledJobs).length).toBe(beforeJobs);
        expect((yield* notifications.getScheduledNotifications).length).toBe(beforeNotifications);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] calls.declineDm", () => {
  it.live(
    "settles the decline once and records the outcome for the callee",
    Effect.fn(
      function* () {
        const jobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        const callId = createId();

        yield* startDm(callId);
        yield* runMutator(callDmServerMutators.declineDm, { args: { callId }, ctx: fabiaCtx });
        yield* runMutator(callDmServerMutators.declineDm, { args: { callId }, ctx: fabiaCtx });

        const declines = (yield* jobs.getScheduledJobs).filter(
          ({ jobId, payload }) =>
            jobId === "settle-dm-call" &&
            (payload as { readonly trigger: string }).trigger === "declined",
        );

        expect(declines).toEqual([
          expect.objectContaining({ idempotencyKey: `dm-call-settle:${callId}:declined` }),
        ]);
        expect(
          (yield* posthog.getCapturedEvents).filter(
            ({ event }) => event === "dm_call_ring_outcome",
          ),
        ).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({ call_id: callId, outcome: "declined" }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
