import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { pairStoryGate } from "@reintersect/effect/schema";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, Order } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ASSIGN_TEST_TIMEOUT,
  basisVector,
  seedStory,
  seedUnits,
  sourceRow,
  tiltedVector,
} from "#stories/assign/testFixtures";
import {
  makeStoryTaskLogMemory,
  openRouterAnswer,
  scriptedOpenRouter,
} from "#stories/task/testFixtures";
import { conversationUnitKey } from "#stories/units/types";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { rescorePooledUnits } from "./rescore.ts";

const [PAIR_A, PAIR_B] = Array.sort([BRUNO_MEMBER_ID, FABIA_MEMBER_ID], Order.string);

describe("rescorePooledUnits", () => {
  it.effect(
    "votes the room's pooled units into a new story from one loaded room",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const [first, second, near, far] = yield* Effect.all(
          Array.makeBy(4, () => seedConversation(ALL_HANDS_TEAM_ID)),
        );
        const key = conversationUnitKey;

        yield* seedStory("digest");
        yield* seedUnits([
          { sourceKey: key(first), sourceId: first, embedding: basisVector(0) },
          { sourceKey: key(second), sourceId: second, embedding: tiltedVector(0.95) },
          { sourceKey: key(near), sourceId: near, embedding: tiltedVector(0.9) },
          { sourceKey: key(far), sourceId: far, embedding: basisVector(9) },
        ]);
        yield* db.storySource.createMany({
          data: [
            sourceRow({ storyId: "digest", sourceKey: key(first), postId: first, state: "active" }),
            sourceRow({
              storyId: "digest",
              sourceKey: key(second),
              postId: second,
              state: "active",
            }),
          ],
        });

        const log = yield* makeStoryTaskLogMemory;
        const openRouter = scriptedOpenRouter(() => openRouterAnswer({}, 0));

        const signals = yield* rescorePooledUnits({
          organizationId: REINTERSECT_ORG_ID,
          roomKey: "workspace",
          storyIds: ["digest"],
        }).pipe(
          Effect.provide(
            Layer.mergeAll(
              log.layer,
              openRouter.layer,
              AiObservabilityDisabled,
              BackgroundJobsTestLayer,
              RedisTestLayer,
            ),
          ),
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        );
        const placed = yield* db.storySource.findMany({
          where: { storyId: "digest", sourceKey: { in: [key(near), key(far)] } },
          select: { sourceKey: true, assignedRule: true },
        });

        expect(signals).toStrictEqual([{ storyId: "digest", urgency: "normal" }]);
        expect(placed).toStrictEqual([{ sourceKey: key(near), assignedRule: "similar" }]);
        expect(openRouter.requests).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "votes a pooled DM into a new workspace story by its neighbours there and leaves far units pooled",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const members = yield* Effect.all(
          Array.makeBy(4, () => seedConversation(ALL_HANDS_TEAM_ID)),
        );
        const unrelated = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const gate = pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);
        const nearDm = `dm:${PAIR_A}:${PAIR_B}:near-window`;
        const farDm = `dm:${PAIR_A}:${PAIR_B}:far-window`;
        const key = conversationUnitKey;

        yield* seedStory("pricing");
        yield* seedUnits([
          ...Array.zipWith(members, [1, 0.98, 0.96, 0.94], (postId, tilt) => ({
            sourceKey: key(postId),
            sourceId: postId,
            embedding: tiltedVector(tilt),
          })),
          { sourceKey: key(unrelated), sourceId: unrelated, embedding: basisVector(9) },
          {
            sourceKey: nearDm,
            sourceId: "near-window",
            kind: "dmWindow" as const,
            roomKey: gate,
            embedding: tiltedVector(0.97),
          },
          {
            sourceKey: farDm,
            sourceId: "far-window",
            kind: "dmWindow" as const,
            roomKey: gate,
            embedding: basisVector(9),
          },
        ]);
        yield* db.storySource.createMany({
          data: Array.map(members, (postId) =>
            sourceRow({ storyId: "pricing", sourceKey: key(postId), postId, state: "active" }),
          ),
        });

        const log = yield* makeStoryTaskLogMemory;
        const openRouter = scriptedOpenRouter(() => openRouterAnswer({}, 0));

        const signals = yield* rescorePooledUnits({
          organizationId: REINTERSECT_ORG_ID,
          roomKey: "workspace",
          storyIds: ["pricing"],
        }).pipe(
          Effect.provide(
            Layer.mergeAll(
              log.layer,
              openRouter.layer,
              AiObservabilityDisabled,
              BackgroundJobsTestLayer,
              RedisTestLayer,
            ),
          ),
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        );
        const placed = yield* db.storySource.findMany({
          where: { sourceKey: { in: [nearDm, farDm, key(unrelated)] } },
          select: { storyId: true, sourceKey: true, assignedRule: true, gateKind: true },
        });

        expect(signals).toStrictEqual([{ storyId: "pricing", urgency: "normal" }]);
        expect(placed).toStrictEqual([
          { storyId: "pricing", sourceKey: nearDm, assignedRule: "similar", gateKind: "pair" },
        ]);
        expect(openRouter.requests).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );
});
