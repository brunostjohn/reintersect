import type {
  ScheduleUnpromptedTurnOptions,
  UnpromptedScheduleOutcome,
} from "#circleAgent/unpromptedTypes";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Layer, Option, TestClock } from "effect";
import { beforeEach } from "vitest";
import { CircleAgentUnpromptedScheduling, UnpromptedAnchor } from "#circleAgent/unpromptedTypes";
import { fireCircleAgentWatch } from "./fire.ts";
import { WATCH_JEV_QUESTIONS_VERSION } from "./questions.ts";

const TEST_TIMEOUT = { timeout: 60_000 };

const WATCH_ID = "watch-incidents";

const NOW = Date.parse("2026-10-22T10:00:00.000Z");

const POST_IDS = ["fire-post-1", "fire-post-2", "fire-post-3", "fire-post-4", "fire-post-5"];

interface SchedulerFake {
  calls: Array<ScheduleUnpromptedTurnOptions>;
  outcome: UnpromptedScheduleOutcome;
}

const fake: SchedulerFake = { calls: [], outcome: "scheduled" };

const SchedulingTestLayer = Layer.succeed(CircleAgentUnpromptedScheduling, {
  schedule: (options) =>
    Effect.sync(() => {
      fake.calls.push(options);

      return fake.outcome;
    }),
});

const TEST_LAYER = Layer.mergeAll(createAllDbsLayer({ seed: true }), SchedulingTestLayer);

interface HitSeed {
  readonly id: string;
  readonly postId: string;
  readonly firedAt?: Date;
  readonly turnSourceKey?: string;
}

const seedWatch = (status: "active" | "paused" = "active") =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamMessageBoardPost.createMany({
      data: Array.map(POST_IDS, (id) => ({
        id,
        teamId: ALL_HANDS_TEAM_ID,
        authorId: BRUNO_MEMBER_ID,
        title: { type: "doc", content: [] },
        content: { type: "doc", content: [] },
        fromChat: true,
      })),
    });
    yield* db.circleAgentWatch.create({
      data: {
        id: WATCH_ID,
        organizationId: REINTERSECT_ORG_ID,
        teamId: FRENS_TEAM_ID,
        topic: "Production incidents",
        description: "Outages or degraded service anyone is dealing with",
        terms: ["incident", "outage"],
        status,
      },
    });
  });

const seedHits = (hits: ReadonlyArray<HitSeed>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.circleAgentWatchHit.createMany({
      data: Array.map(hits, ({ id, postId, firedAt, turnSourceKey }) => ({
        id,
        watchId: WATCH_ID,
        postId,
        teamId: ALL_HANDS_TEAM_ID,
        messageIds: [],
        searchScore: 0.8,
        verdict: "match" as const,
        jevScore: 0.9,
        questionsVersion: WATCH_JEV_QUESTIONS_VERSION,
        firedAt: firedAt ?? null,
        turnSourceKey: turnSourceKey ?? null,
      })),
    }),
  );

const firedHitsBefore = (age: Duration.DurationInput) =>
  Array.map(Array.take(POST_IDS, 3), (postId, index) => ({
    id: `fired-${index}`,
    postId,
    firedAt: new Date(NOW - Duration.toMillis(age)),
    turnSourceKey: `circle-agent-watch-${WATCH_ID}-fired-${index}`,
  }));

const fireAt = (hitIds: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW);
    yield* fireCircleAgentWatch({ watchId: WATCH_ID, hitIds });
  });

const hitRow = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.circleAgentWatchHit.findUniqueOrThrow({ where: { id } }),
  );

const watchRow = Effect.flatMap(PrismaService, (db) =>
  db.circleAgentWatch.findUniqueOrThrow({ where: { id: WATCH_ID } }),
);

const matchedEvents = Effect.flatMap(PosthogTest, ({ getCapturedEvents }) =>
  Effect.map(getCapturedEvents, (events) =>
    Array.filter(events, ({ event }) => event === "circle_agent_watch_matched"),
  ),
);

describe("fireCircleAgentWatch", () => {
  beforeEach(() => {
    fake.calls = [];
    fake.outcome = "scheduled";
  });

  it.effect(
    "starts one watch turn in the home circle and marks its hits fired",
    () =>
      Effect.gen(function* () {
        const runKey = `${WATCH_ID}-hit-a.hit-b`;
        const turnSourceKey = `circle-agent-watch-${runKey}`;

        yield* seedWatch();
        yield* seedHits([
          { id: "hit-a", postId: "fire-post-1" },
          { id: "hit-b", postId: "fire-post-2" },
        ]);
        yield* fireAt(["hit-b", "hit-a"]);

        const watch = yield* watchRow;

        expect(fake.calls).toStrictEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            circleId: FRENS_TEAM_ID,
            sourceKey: runKey,
            anchor: UnpromptedAnchor.NewMessage({ teamId: FRENS_TEAM_ID }),
            origin: { _tag: "Watch", watchId: WATCH_ID, hitIds: ["hit-a", "hit-b"] },
            connectionMemberId: Option.none(),
          },
        ]);
        expect(yield* hitRow("hit-a")).toMatchObject({ firedAt: new Date(NOW), turnSourceKey });
        expect(yield* hitRow("hit-b")).toMatchObject({ firedAt: new Date(NOW), turnSourceKey });
        expect(watch.hitCount).toBe(2);
        expect(watch.lastHitAt).toStrictEqual(new Date(NOW));
        expect(yield* matchedEvents).toMatchObject([
          { properties: { conversation_count: 2, posted: true } },
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "does nothing on a redelivery once the hits fired",
    () =>
      Effect.gen(function* () {
        yield* seedWatch();
        yield* seedHits([{ id: "hit-a", postId: "fire-post-1" }]);
        yield* fireAt(["hit-a"]);
        yield* fireAt(["hit-a"]);

        expect(fake.calls).toHaveLength(1);
        expect((yield* watchRow).hitCount).toBe(1);
        expect(yield* matchedEvents).toHaveLength(1);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "holds a fourth fire inside a day",
    () =>
      Effect.gen(function* () {
        yield* seedWatch();
        yield* seedHits([...firedHitsBefore("2 hours"), { id: "hit-new", postId: "fire-post-4" }]);
        yield* fireAt(["hit-new"]);

        expect(fake.calls).toStrictEqual([]);
        expect((yield* hitRow("hit-new")).firedAt).toBeNull();
        expect(yield* matchedEvents).toMatchObject([
          { properties: { conversation_count: 1, posted: false } },
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "counts only fires from the last day toward the cap",
    () =>
      Effect.gen(function* () {
        yield* seedWatch();
        yield* seedHits([...firedHitsBefore("25 hours"), { id: "hit-new", postId: "fire-post-4" }]);
        yield* fireAt(["hit-new"]);

        expect(fake.calls).toHaveLength(1);
        expect((yield* hitRow("hit-new")).firedAt).toStrictEqual(new Date(NOW));
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves the hits unfired when the turn can't start",
    () =>
      Effect.gen(function* () {
        fake.outcome = "unavailable";

        yield* seedWatch();
        yield* seedHits([{ id: "hit-a", postId: "fire-post-1" }]);
        yield* fireAt(["hit-a"]);

        expect((yield* hitRow("hit-a")).firedAt).toBeNull();
        expect((yield* watchRow).hitCount).toBe(0);
        expect(yield* matchedEvents).toMatchObject([{ properties: { posted: false } }]);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "skips a watch that is no longer active",
    () =>
      Effect.gen(function* () {
        yield* seedWatch("paused");
        yield* seedHits([{ id: "hit-a", postId: "fire-post-1" }]);
        yield* fireAt(["hit-a"]);

        expect(fake.calls).toStrictEqual([]);
        expect(yield* matchedEvents).toStrictEqual([]);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "pauses a watch whose home circle became external instead of firing it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedWatch();
        yield* seedHits([{ id: "hit-a", postId: "fire-post-1" }]);
        yield* db.team.update({ where: { id: FRENS_TEAM_ID }, data: { external: true } });
        yield* fireAt(["hit-a"]);

        expect(fake.calls).toStrictEqual([]);
        expect(yield* watchRow).toMatchObject({
          status: "paused",
          pausedReason: "circleShared",
          hitCount: 0,
        });
        expect((yield* hitRow("hit-a")).firedAt).toBeNull();
        expect(yield* matchedEvents).toStrictEqual([]);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );
});
