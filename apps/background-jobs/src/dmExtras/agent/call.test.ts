import type { CallReminderJob } from "#dmExtras/scheduling";
import type { DmAgentContext } from "./context.ts";
import type { DmAgentPlan } from "./plan.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CALL_JOIN_WINDOW_MS, claimDmRingOutcome } from "@reintersect/effect/calls";
import { DM_PLANNED_CALL_JOIN_WINDOW_MS } from "@reintersect/effect/schema";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Ref, TestClock } from "effect";
import { SCHEDULE_CALL_TOOL_NAME } from "#circleAgent/scheduleCallTool";
import { pairFromMembers } from "#dmExtras/pair";
import { DmExtrasScheduling } from "#dmExtras/scheduling";
import { DmExtrasSchedulingLive } from "#dmExtras/schedulingLive";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { dmPlanServices } from "#testFixtures/dmAgentPlan";
import { carryOutDmPlan } from "./carryOut.ts";
import { makeDirectScheduleCallTool } from "./scheduleCall.ts";

const TEST_TIMEOUT = { timeout: 60_000 };

const CALL_OPTIONS = { toolCallId: "call", messages: [], context: {} };

const NOW = Date.parse("2026-10-12T09:00:00.000Z");

const FRIDAY_TEN_IN_DUBLIN = Date.parse("2026-10-16T09:00:00.000Z");

const DAY_MS = 86_400_000;

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const CONTEXT = {
  pair: pairFromMembers(BRUNO_MEMBER_ID, FABIA_MEMBER_ID, REINTERSECT_ORG_ID),
  mentioner: { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, name: "Bruno", timeZone: null },
  partner: { memberId: FABIA_MEMBER_ID, userId: "unused", name: "Fabia", timeZone: null },
  subject: BRUNO,
  room: { usableEmoji: [], roster: [], askerMemberId: "" },
} as unknown as DmAgentContext;

const TURN = {
  id: "dm-call-turn",
  agentMessageId: "unused",
  runConversationId: "unused",
  sourceMessageId: "unused",
};

const callPlan = (scheduledFor: number) =>
  ({
    kind: "call",
    message: "Scheduled for Friday 16 October at 10:00 (Europe/Dublin).",
    call: {
      callId: createId(),
      title: "Launch check-in",
      scheduledFor,
      durationMinutes: 45,
      timeZone: "Europe/Dublin",
    },
  }) satisfies DmAgentPlan;

const callTestLayer = (reminders: Ref.Ref<ReadonlyArray<CallReminderJob>>) =>
  dmPlanServices({ callReminder: (job) => Ref.update(reminders, Array.append(job)) });

const TestDbLayer = createAllDbsLayer({ seed: true });

const LiveReminders = DmExtrasSchedulingLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer));

const paragraphText = (content: Option.Option<unknown>) =>
  JSON.stringify(Option.getOrNull(content));

describe("the join window a planned call between two people uses", () => {
  it("is the one every other call uses", () => {
    expect(DM_PLANNED_CALL_JOIN_WINDOW_MS).toBe(CALL_JOIN_WINDOW_MS);
  });
});

describe("makeDirectScheduleCallTool", () => {
  it.effect("stages a call for the two people, in the asker's time zone, inviting nobody", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const schedule = yield* makeDirectScheduleCallTool("Europe/Dublin");

      const first = yield* Effect.promise(() =>
        Promise.resolve(
          schedule.tools[SCHEDULE_CALL_TOOL_NAME]?.execute?.(
            { startsAt: "2026-10-15T10:00" },
            CALL_OPTIONS,
          ),
        ),
      );
      const second = yield* Effect.promise(() =>
        Promise.resolve(
          schedule.tools[SCHEDULE_CALL_TOOL_NAME]?.execute?.(
            { startsAt: "2026-10-16T10:00", durationMinutes: 45, title: "Launch check-in" },
            CALL_OPTIONS,
          ),
        ),
      );
      const staged = yield* schedule.staged;

      expect(first).toMatchObject({ staged: true, durationMinutes: 30, title: null });
      expect(second).toMatchObject({
        staged: true,
        startsAt: "Friday, 16 October 2026 at 10:00 (Europe/Dublin)",
        durationMinutes: 45,
        title: "Launch check-in",
        next: expect.stringContaining("This replaces the call you staged earlier in this turn."),
      });
      expect(staged).toStrictEqual(
        Option.some({
          callId: expect.any(String),
          title: "Launch check-in",
          scheduledFor: FRIDAY_TEN_IN_DUBLIN,
          durationMinutes: 45,
          timeZone: "Europe/Dublin",
          invitees: [],
          inviteEmails: [],
        }),
      );
    }),
  );

  it.effect("stages nothing for a time that has passed", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const schedule = yield* makeDirectScheduleCallTool("Europe/Dublin");

      yield* Effect.promise(() =>
        Promise.resolve(
          schedule.tools[SCHEDULE_CALL_TOOL_NAME]?.execute?.(
            { startsAt: "2026-10-01T10:00" },
            CALL_OPTIONS,
          ),
        ).catch(() => undefined),
      );

      expect(yield* schedule.staged).toStrictEqual(Option.none());
    }),
  );
});

describe("carryOutDmPlan for a call", () => {
  it.effect(
    "plans the call with its card before it answers, and a retried turn plans nothing twice",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const scheduling = yield* DmExtrasScheduling;

        const plan = callPlan(Date.now() + DAY_MS);
        const carryOut = carryOutDmPlan({ plan, turn: TURN, context: CONTEXT, actions: [] }).pipe(
          Effect.provide(dmPlanServices({ callReminder: scheduling.callReminder })),
        );

        const answer = yield* carryOut;
        const retried = yield* carryOut;

        const calls = yield* db.call.findMany({
          where: { id: plan.call.callId },
          include: { participants: true },
        });
        const cards = yield* db.memberChatMessage.findMany({
          where: { callId: plan.call.callId },
          select: { kind: true, systemData: true, fromMemberId: true, toMemberId: true },
        });

        expect(answer.outcome).toBe("call");
        expect(retried.outcome).toBe("call");
        expect(paragraphText(answer.content)).toContain("Scheduled for Friday 16 October");
        expect(calls).toMatchObject([
          {
            createdById: BRUNO_MEMBER_ID,
            teamId: null,
            status: "scheduled",
            scheduledFor: new Date(plan.call.scheduledFor),
            durationMinutes: 45,
            timeZone: "Europe/Dublin",
            title: "Launch check-in",
          },
        ]);
        expect(calls[0]?.shareToken).not.toBe(plan.call.callId);
        expect(calls[0]?.participants).toHaveLength(2);
        expect(cards).toStrictEqual([
          {
            kind: "call",
            systemData: { type: "call", phase: "scheduled" },
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
          },
        ]);

        const reminder = expect.objectContaining({
          payload: { callId: plan.call.callId, scheduledForMs: plan.call.scheduledFor },
          options: expect.objectContaining({
            deduplication: { id: `reminder:${plan.call.callId}:${plan.call.scheduledFor}` },
          }),
        });

        expect(
          Array.filter(yield* jobs.getScheduledJobs, ({ jobId }) => jobId === "send-call-reminder"),
        ).toEqual([reminder, reminder]);
      }).pipe(Effect.provide(Layer.merge(TestDbLayer, LiveReminders))),
    TEST_TIMEOUT,
  );

  it.effect(
    "says the call could not be scheduled, and arms no reminder, when it cannot be created",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const reminders = yield* Ref.make<ReadonlyArray<CallReminderJob>>([]);
        const plan = callPlan(0);

        const answer = yield* carryOutDmPlan({
          plan,
          turn: TURN,
          context: CONTEXT,
          actions: [],
        }).pipe(Effect.provide(callTestLayer(reminders)));

        expect(answer.outcome).toBe("failed");
        expect(paragraphText(answer.content)).toContain("Couldn't schedule the call.");
        expect(yield* db.call.findUnique({ where: { id: plan.call.callId } })).toBeNull();
        expect(yield* Ref.get(reminders)).toStrictEqual([]);
      }).pipe(Effect.provide(TestDbLayer)),
    TEST_TIMEOUT,
  );
});

describe("the ring outcome of a call between two people", () => {
  const seedPairCall = Effect.fn("test.seedPairCall")(function* (scheduledFor: Date | null) {
    const db = yield* PrismaService;

    const id = createId();
    const { memberAId, memberBId } = CONTEXT.pair;

    yield* db.call.create({
      data: {
        id,
        organizationId: REINTERSECT_ORG_ID,
        createdById: BRUNO_MEMBER_ID,
        dmMemberAId: memberAId,
        dmMemberBId: memberBId,
        shareToken: id,
        roomName: `call_${id}`,
        scheduledFor,
      },
    });

    return id;
  });

  it.effect(
    "is kept on a planned call without counting as a ring, and counts for a call that rang",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const plannedId = yield* seedPairCall(new Date(Date.now() + DAY_MS));
        const rungId = yield* seedPairCall(null);

        yield* claimDmRingOutcome({ callId: plannedId, outcome: "answered", nowMs: Date.now() });
        yield* claimDmRingOutcome({ callId: rungId, outcome: "answered", nowMs: Date.now() });

        const outcomes = yield* db.call.findMany({
          where: { id: { in: [plannedId, rungId] } },
          select: { ringOutcome: true },
        });
        const counted = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "dm_call_ring_outcome",
        );

        expect(outcomes).toStrictEqual([{ ringOutcome: "answered" }, { ringOutcome: "answered" }]);
        expect(counted).toMatchObject([{ properties: { call_id: rungId, outcome: "answered" } }]);
      }).pipe(Effect.provide(Layer.merge(TestDbLayer, AnalyticsTestLayer))),
    TEST_TIMEOUT,
  );
});
