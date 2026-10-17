import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Duration, Effect, Exit, TestClock } from "effect";
import { vi } from "vitest";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { activityServerMutators, homeServerMutators } from "#mutations/server/activity";

const flag = vi.hoisted(() => ({ enabled: true }));

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(flag.enabled) };
});

const ctx = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

const MONDAY = Date.UTC(2026, 9, 12, 8);

const CLOCK_AT = Date.UTC(2030, 0, 6, 8);

const AWAY_FROM = Date.UTC(2020, 0, 6, 8);

const seedItem = Effect.gen(function* () {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.activityItem.create({
    data: {
      id,
      memberId: BRUNO_MEMBER_ID,
      subjectKey: "agentChat:chat-1",
      subjectKind: "agentChat",
      subjectId: "chat-1",
      tier: "needsYou",
      reason: "agentApproval",
      reasonAt: new Date(MONDAY),
      lastEventAt: new Date(MONDAY),
    },
  });

  return id;
});

describe("[zero.server] activity", () => {
  it.effect(
    "captures Done and Snooze after they commit",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        const id = yield* seedItem;
        yield* runMutator(activityServerMutators.snooze, {
          args: { id, preset: "untilReply", until: null },
          ctx,
        });
        yield* runMutator(activityServerMutators.done, { args: { id, via: "keyboard" }, ctx });

        const captures = yield* posthog.getCapturedEvents;

        expect(captures.map(({ event }) => event)).toEqual([
          "activity_item_snoozed",
          "activity_item_done",
        ]);
        expect(captures[0]?.properties).toMatchObject({ preset: "untilReply", source: "preset" });
        expect(captures[1]?.properties).toMatchObject({ reason: "agentApproval", via: "keyboard" });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures a typed snooze as typed and refuses one past 30 days without capturing",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        const id = yield* seedItem;
        const now = Date.now();
        const tooFar = yield* runMutator(activityServerMutators.snooze, {
          args: { id, preset: null, until: now + Duration.toMillis(Duration.days(31)) },
          ctx,
        }).pipe(Effect.exit);
        yield* runMutator(activityServerMutators.snooze, {
          args: { id, preset: null, until: now + Duration.toMillis(Duration.hours(2)) },
          ctx,
        });

        const captures = yield* posthog.getCapturedEvents;

        expect(Exit.isFailure(tooFar)).toBe(true);
        expect(captures.map(({ event }) => event)).toEqual(["activity_item_snoozed"]);
        expect(captures[0]?.properties).toMatchObject({ preset: null, source: "typed" });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] home.lookedAt", () => {
  it.effect(
    "opens one pending brief per away window and queues its job once",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        yield* db.memberActivityState.create({
          data: { memberId: BRUNO_MEMBER_ID, lastActiveAt: new Date(AWAY_FROM) },
        });
        yield* TestClock.setTime(CLOCK_AT);

        yield* runMutator(homeServerMutators.lookedAt, { args: {}, ctx });
        yield* runMutator(homeServerMutators.lookedAt, { args: {}, ctx });

        const briefs = yield* db.memberBrief.findMany({ where: { memberId: BRUNO_MEMBER_ID } });
        const scheduled = yield* jobs.getScheduledJobs;

        expect(briefs).toHaveLength(1);
        expect(briefs[0]).toMatchObject({ status: "pending" });
        expect(briefs[0]?.windowStartedAt.getTime()).toBe(AWAY_FROM);
        expect(briefs[0]?.windowEndedAt.getTime()).toBeGreaterThanOrEqual(
          AWAY_FROM + Duration.toMillis(Duration.hours(8)),
        );
        expect(scheduled.filter(({ jobId }) => jobId === "generate-home-brief")).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "queues nothing for a member who wasn't away",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        yield* db.memberActivityState.create({
          data: { memberId: BRUNO_MEMBER_ID, lastActiveAt: new Date(CLOCK_AT - 60_000) },
        });
        yield* TestClock.setTime(CLOCK_AT);

        yield* runMutator(homeServerMutators.lookedAt, { args: {}, ctx });

        expect(yield* db.memberBrief.count({ where: { memberId: BRUNO_MEMBER_ID } })).toBe(0);
        expect(
          (yield* jobs.getScheduledJobs).filter(({ jobId }) => jobId === "generate-home-brief"),
        ).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
