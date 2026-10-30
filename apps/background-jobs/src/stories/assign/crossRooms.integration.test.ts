import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Duration, Effect, HashMap, Option, Order } from "effect";
import { STORY_DETECTION_KNN_MIN_COSINE } from "#stories/themes/edges";
import { nearestNeighbors } from "#stories/themes/knn";
import { STORY_DETECTION_HORIZON } from "#stories/themes/room";
import { STORY_EMBEDDING_DIMENSIONS } from "#stories/themes/types";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";
import { loadCrossRooms } from "./crossRooms.ts";
import {
  ASSIGN_AT,
  ASSIGN_TEST_TIMEOUT,
  basisVector,
  seedUnits,
  tiltedVector,
} from "./testFixtures.ts";

const NOW_MS = ASSIGN_AT.getTime() + Duration.toMillis(Duration.days(1));

const OUTSIDE_HORIZON = new Date(
  NOW_MS - Duration.toMillis(STORY_DETECTION_HORIZON) - Duration.toMillis(Duration.days(1)),
);

const planeVector = (cosine: number) =>
  Array.replace(Array.replace(basisVector(3), 0, cosine), 3, Math.sqrt(1 - cosine * cosine));

const ROOM_VECTORS = [
  tiltedVector(1),
  tiltedVector(0.9),
  tiltedVector(0.75),
  planeVector(0.8),
  planeVector(0.5),
  basisVector(5),
  basisVector(7),
];

const crossKey = (index: number) => `conv:cross-${index}`;

const OLD_ANCHOR = crossKey(5);

describe("loadCrossRooms", () => {
  it.effect(
    "loads the room's shipped unit set, horizon units plus anchors of any age, with the all-pairs baseline",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedUnits([
          ...Array.map(ROOM_VECTORS, (embedding, index) => ({
            sourceKey: crossKey(index),
            sourceId: `cross-${index}`,
            embedding,
          })),
          {
            sourceKey: "conv:cross-stale",
            sourceId: "cross-stale",
            embedding: tiltedVector(0.8),
          },
          {
            sourceKey: "conv:cross-old-model",
            sourceId: "cross-old-model",
            embedding: tiltedVector(0.6),
            embeddingModel: "openai/other-embedding",
          },
          {
            sourceKey: "conv:cross-ineligible",
            sourceId: "cross-ineligible",
            embedding: tiltedVector(0.3),
            eligible: false,
          },
          {
            sourceKey: "conv:cross-elsewhere",
            sourceId: "cross-elsewhere",
            embedding: tiltedVector(0.2),
            roomKey: "member:elsewhere",
          },
        ]);
        yield* db.storyUnit.updateMany({
          where: { sourceKey: { in: [OLD_ANCHOR, "conv:cross-stale"] } },
          data: { lastActivityAt: OUTSIDE_HORIZON },
        });

        const rooms = yield* loadCrossRooms({
          organizationId: REINTERSECT_ORG_ID,
          roomKeys: [STORY_UNIT_WORKSPACE_ROOM],
          anchorKeys: [OLD_ANCHOR, "conv:cross-elsewhere"],
          nowMs: NOW_MS,
        });

        const room = HashMap.unsafeGet(rooms, STORY_UNIT_WORKSPACE_ROOM);
        const expected = Option.getOrThrow(
          nearestNeighbors({
            vectors: Array.map(ROOM_VECTORS, (vector, index) => ({
              unitKey: crossKey(index),
              vector,
            })),
            dimensions: STORY_EMBEDDING_DIMENSIONS,
            k: 0,
            minCosine: STORY_DETECTION_KNN_MIN_COSINE,
          }).baseline,
        );
        const actual = Option.getOrThrow(room.baseline);

        expect(
          Array.sort(
            Array.map(room.units, ({ unitKey }) => unitKey),
            Order.string,
          ),
        ).toStrictEqual(Array.map(ROOM_VECTORS, (_, index) => crossKey(index)));
        expect(actual.mean).toBeCloseTo(expected.mean, 12);
        expect(actual.sd).toBeCloseTo(expected.sd, 12);
      }).pipe(
        Effect.provide(createAllDbsLayer({ seed: true })),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
      ),
    ASSIGN_TEST_TIMEOUT,
  );
});
