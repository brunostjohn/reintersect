import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { TypeSafeUnavailableError } from "@reintersect/effect/errors";
import { TypeSafe } from "@reintersect/effect/services";
import { MeilisearchTest, MeilisearchTestLayer, RedisTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Layer, TestClock } from "effect";
import { beforeEach } from "vitest";
import { withConfig } from "#circleChat/proactive/detectFixtures";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { WATCH_JEV_QUESTIONS_VERSION } from "./questions.ts";
import { sweepCircleAgentWatches } from "./sweep.ts";

const TEST_TIMEOUT = { timeout: 60_000 };

const WATCH_ID = "watch-pricing";

const NOW = Date.parse("2026-10-22T10:00:00.000Z");

const WATCH_CREATED = NOW - Duration.toMillis(Duration.hours(1));

const WINDOW_END = NOW - Duration.toMillis(Duration.minutes(2));

const FIVE_MINUTES = Duration.toMillis(Duration.minutes(5));

const NEAR_POSTS = ["watch-near-1", "watch-near-2", "watch-near-3", "watch-near-4", "watch-near-5"];

const FAR_POST = "watch-far-1";

interface JevFake {
  calls: number;
  configured: boolean;
  score: number;
}

const jev: JevFake = { calls: 0, configured: true, score: 0.9 };

const JevTestLayer = Layer.succeed(
  TypeSafe,
  TypeSafe.make({
    isConfigured: true,
    systemOne: () =>
      Effect.suspend(() => {
        jev.calls += 1;

        return jev.configured
          ? Effect.succeed({
              model: "jev-test",
              answers: { about: { type: "noul", noul: jev.score } },
              usage: { input_tokens: 90, output_tokens: 2 },
            })
          : Effect.fail(new TypeSafeUnavailableError({ message: "TypeSafe isn't configured" }));
      }) as never,
  }),
);

const TEST_LAYER = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  MeilisearchTestLayer,
  RedisTestLayer,
  BackgroundJobsTestLayer,
  JevTestLayer,
);

const seedWatchWorld = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.updateMany({
    where: { id: { in: [ALL_HANDS_TEAM_ID, FRENS_TEAM_ID, AUSTIN_TEAM_ID] } },
    data: { visibility: "public", external: false, kind: "chat" },
  });
  yield* db.teamMessageBoardPost.createMany({
    data: Array.map([...NEAR_POSTS, FAR_POST], (id) => ({
      id,
      teamId: id === FAR_POST ? AUSTIN_TEAM_ID : FRENS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: { type: "doc", content: [] },
      content: { type: "doc", content: [] },
      aiGeneratedTitle: `Pricing thread ${id}`,
      fromChat: true,
    })),
  });
  yield* db.circleAgentWatch.create({
    data: {
      id: WATCH_ID,
      organizationId: REINTERSECT_ORG_ID,
      teamId: BRUNO_TEAM_ID,
      topic: "Pricing changes",
      description: "Anyone discussing a change to our plan prices",
      terms: ["pricing", "tiers"],
      createdAt: new Date(WATCH_CREATED),
    },
  });
});

const commentHit = (id: string, postId: string | null, score: number, teamId = FRENS_TEAM_ID) => ({
  id,
  teamId,
  postId,
  conversationId: postId,
  _rankingScore: score,
});

const respondWith = (comments: ReadonlyArray<ReturnType<typeof commentHit>>) =>
  Effect.flatMap(MeilisearchTest, ({ setSearchResponses }) => setSearchResponses([comments, []]));

const sweepAt = (now: number) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(now);
    yield* sweepCircleAgentWatches;
  });

const watchHits = Effect.flatMap(PrismaService, (db) =>
  db.circleAgentWatchHit.findMany({ where: { watchId: WATCH_ID }, orderBy: { postId: "asc" } }),
);

const fireJobs = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (jobs) =>
    Array.filter(jobs, ({ jobId }) => jobId === "circle-agent-watch-fire"),
  ),
);

const checkedThroughAt = Effect.flatMap(PrismaService, (db) =>
  db.circleAgentWatchSweep
    .findUnique({ where: { organizationId: REINTERSECT_ORG_ID } })
    .pipe(Effect.map((cursor) => cursor?.checkedThroughAt)),
);

describe("sweepCircleAgentWatches", () => {
  beforeEach(() => {
    jev.calls = 0;
    jev.configured = true;
    jev.score = 0.9;
  });

  it.effect(
    "judges a filed conversation in the home circle's audience, saves the hit, fires and advances",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedWatchWorld;
        yield* respondWith([
          commentHit("msg-filed", "watch-near-1", 0.8),
          commentHit("msg-unfiled", null, 0.95),
          commentHit("msg-far", FAR_POST, 0.85, AUSTIN_TEAM_ID),
        ]);
        yield* sweepAt(NOW);

        const hits = yield* watchHits;
        const [commentsRequest] = yield* meilisearch.getSearchRequests;

        expect(hits).toMatchObject([
          {
            postId: "watch-near-1",
            teamId: FRENS_TEAM_ID,
            messageIds: ["msg-filed"],
            verdict: "match",
            jevScore: 0.9,
            questionsVersion: WATCH_JEV_QUESTIONS_VERSION,
            firedAt: null,
          },
        ]);
        expect(jev.calls).toBe(1);
        expect(yield* fireJobs).toStrictEqual([
          {
            jobId: "circle-agent-watch-fire",
            payload: { watchId: WATCH_ID, hitIds: Array.map(hits, ({ id }) => id) },
            idempotencyKey: `${WATCH_ID}-${WINDOW_END}`,
            options: { attempts: 3, backoff: { type: "exponential", delay: 5000, jitter: 0.2 } },
          },
        ]);
        expect(yield* checkedThroughAt).toStrictEqual(new Date(WINDOW_END));
        expect(commentsRequest?.filter).toContain(`"${FRENS_TEAM_ID}"`);
        expect(commentsRequest?.filter).not.toContain(`"${BRUNO_TEAM_ID}"`);
        expect(commentsRequest?.filter).toContain(
          `createdAt >= ${Math.floor(WATCH_CREATED / 1000)} AND createdAt < ${Math.floor(WINDOW_END / 1000)}`,
        );
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "does nothing at all while the kill switch is off",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedWatchWorld;
        yield* respondWith([commentHit("msg-filed", "watch-near-1", 0.8)]);
        yield* sweepAt(NOW).pipe(withConfig([["CIRCLE_AGENT_PROACTIVE", "false"]]));

        expect(jev.calls).toBe(0);
        expect(yield* meilisearch.getSearchRequests).toStrictEqual([]);
        expect(yield* watchHits).toStrictEqual([]);
        expect(yield* fireJobs).toStrictEqual([]);
        expect(yield* checkedThroughAt).toBeUndefined();
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "skips a workspace that has spent its Jev calls and keeps its cursor for later",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedWatchWorld;
        yield* respondWith([commentHit("msg-filed", "watch-near-1", 0.8)]);
        yield* sweepAt(NOW).pipe(withConfig([["AMBIENT_JEV_DAILY_CALLS_CAP", "0"]]));

        expect(jev.calls).toBe(0);
        expect(yield* meilisearch.getSearchRequests).toStrictEqual([]);
        expect(yield* watchHits).toStrictEqual([]);
        expect(yield* checkedThroughAt).toBeUndefined();
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "never asks about a conversation twice and starts the next window at the cursor",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const meilisearch = yield* MeilisearchTest;

        yield* seedWatchWorld;
        yield* respondWith([commentHit("msg-filed", "watch-near-1", 0.8)]);
        yield* sweepAt(NOW);
        yield* db.circleAgentWatchHit.updateMany({
          where: { watchId: WATCH_ID },
          data: { firedAt: new Date(NOW), turnSourceKey: "circle-agent-watch-fired" },
        });
        yield* sweepAt(NOW + FIVE_MINUTES);

        const requests = yield* meilisearch.getSearchRequests;

        expect(jev.calls).toBe(1);
        expect(yield* fireJobs).toHaveLength(1);
        expect(yield* checkedThroughAt).toStrictEqual(new Date(WINDOW_END + FIVE_MINUTES));
        expect(requests[2]?.filter).toContain(
          `createdAt >= ${Math.floor(WINDOW_END / 1000)} AND createdAt < ${Math.floor((WINDOW_END + FIVE_MINUTES) / 1000)}`,
        );
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "fires a saved match again when its fire never ran",
    () =>
      Effect.gen(function* () {
        yield* seedWatchWorld;
        yield* respondWith([commentHit("msg-filed", "watch-near-1", 0.8)]);
        yield* sweepAt(NOW);
        yield* sweepAt(NOW + FIVE_MINUTES);

        const [hit] = yield* watchHits;
        const jobs = yield* fireJobs;

        expect(jev.calls).toBe(1);
        expect(Array.map(jobs, ({ payload }) => payload)).toStrictEqual(
          Array.replicate({ watchId: WATCH_ID, hitIds: [hit?.id] }, 2),
        );
        expect(Array.map(jobs, ({ idempotencyKey }) => idempotencyKey)).toStrictEqual([
          `${WATCH_ID}-${WINDOW_END}`,
          `${WATCH_ID}-${WINDOW_END + FIVE_MINUTES}`,
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "asks about at most three conversations per watch per sweep",
    () =>
      Effect.gen(function* () {
        yield* seedWatchWorld;
        yield* respondWith(
          Array.map(NEAR_POSTS, (postId, index) =>
            commentHit(`msg-${index}`, postId, 0.9 - index / 20),
          ),
        );
        yield* sweepAt(NOW);

        expect(jev.calls).toBe(3);
        expect(Array.map(yield* watchHits, ({ postId }) => postId)).toStrictEqual([
          "watch-near-1",
          "watch-near-2",
          "watch-near-3",
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "fails closed while Jev is unavailable, then asks again within the hour",
    () =>
      Effect.gen(function* () {
        jev.configured = false;

        yield* seedWatchWorld;
        yield* respondWith([commentHit("msg-filed", "watch-near-1", 0.8)]);
        yield* sweepAt(NOW);

        expect(yield* watchHits).toMatchObject([{ verdict: "unavailable", jevScore: null }]);
        expect(yield* fireJobs).toStrictEqual([]);
        expect(yield* checkedThroughAt).toStrictEqual(new Date(WINDOW_END));

        jev.configured = true;

        yield* respondWith([]);
        yield* sweepAt(NOW + FIVE_MINUTES);

        expect(jev.calls).toBe(2);
        expect(yield* watchHits).toMatchObject([{ verdict: "match", jevScore: 0.9 }]);
        expect(yield* fireJobs).toHaveLength(1);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "stops asking again once an unavailable verdict is an hour old",
    () =>
      Effect.gen(function* () {
        jev.configured = false;

        yield* seedWatchWorld;
        yield* respondWith([commentHit("msg-filed", "watch-near-1", 0.8)]);
        yield* sweepAt(NOW);
        yield* respondWith([]);
        yield* sweepAt(NOW + Duration.toMillis(Duration.minutes(61)));

        expect(jev.calls).toBe(1);
        expect(yield* fireJobs).toStrictEqual([]);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );

  it.effect(
    "pauses a watch whose home circle became external before searching or asking Jev",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const meilisearch = yield* MeilisearchTest;

        yield* seedWatchWorld;
        yield* respondWith([commentHit("msg-filed", "watch-near-1", 0.8)]);
        yield* sweepAt(NOW);
        yield* db.team.update({ where: { id: BRUNO_TEAM_ID }, data: { external: true } });
        yield* respondWith([commentHit("msg-later", "watch-near-2", 0.9)]);
        yield* sweepAt(NOW + FIVE_MINUTES);

        const watch = yield* db.circleAgentWatch.findUniqueOrThrow({ where: { id: WATCH_ID } });

        expect(watch).toMatchObject({ status: "paused", pausedReason: "circleShared" });
        expect(jev.calls).toBe(1);
        expect(Array.map(yield* watchHits, ({ postId }) => postId)).toStrictEqual(["watch-near-1"]);
        expect(yield* fireJobs).toHaveLength(1);
        expect(yield* meilisearch.getSearchRequests).toHaveLength(2);
      }).pipe(Effect.provide(TEST_LAYER)),
    TEST_TIMEOUT,
  );
});
