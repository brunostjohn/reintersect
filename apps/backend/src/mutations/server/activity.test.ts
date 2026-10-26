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

  const id = yield* seedRow;

  yield* db.activityItem.update({ where: { id }, data: { unread: false } });

  return id;
});

const seedRow = Effect.gen(function* () {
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
      unread: true,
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

describe("[zero.server] activity read and delete outcomes", () => {
  it.effect(
    "captures read, marked unread and deleted only when each one changes the row",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        const id = yield* seedRow;
        const twice = (mutator: typeof activityServerMutators.open) =>
          Effect.repeatN(runMutator(mutator, { args: { id }, ctx }), 1);

        yield* twice(activityServerMutators.open);
        yield* twice(activityServerMutators.markUnread);
        yield* twice(activityServerMutators.remove);

        const captures = yield* posthog.getCapturedEvents;

        expect(captures.map(({ event }) => event)).toEqual([
          "activity_item_read",
          "activity_item_marked_unread",
          "activity_item_deleted",
        ]);
        expect(captures[0]?.properties).toMatchObject({
          subject_kind: "agentChat",
          reason: "agentApproval",
          has_open_request: false,
        });
        expect(captures[1]?.properties).toMatchObject({ subject_kind: "agentChat" });
        expect(captures[2]?.properties).toMatchObject({
          subject_kind: "agentChat",
          had_open_request: false,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] activity bulk actions", () => {
  it.effect(
    "captures each committed bulk action and its undo once, and nothing for a no-op",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        yield* seedRow;
        const marked = createId();
        const deleted = createId();
        yield* runMutator(activityServerMutators.markAllRead, { args: { id: marked }, ctx });
        yield* runMutator(activityServerMutators.markAllRead, { args: { id: createId() }, ctx });
        yield* runMutator(activityServerMutators.deleteAllRead, { args: { id: deleted }, ctx });
        yield* Effect.repeatN(
          runMutator(activityServerMutators.undoBulk, { args: { id: deleted }, ctx }),
          1,
        );

        const captures = yield* posthog.getCapturedEvents;

        expect(captures.map(({ event, properties }) => [event, properties])).toMatchObject([
          ["activity_bulk_marked_read", { affected: 1 }],
          ["activity_bulk_deleted_read", { affected: 1, kept: 0 }],
          ["activity_bulk_undone", { kind: "deleteAllRead", restored: 1 }],
        ]);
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
