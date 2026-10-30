import type { CascadeEdge } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Duration, Effect, Option, Order, Record } from "effect";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";
import { loadRoomEdges } from "./neighborhood.ts";
import {
  ASSIGN_AT,
  ASSIGN_TEST_TIMEOUT,
  basisVector,
  seedUnits,
  tiltedVector,
} from "./testFixtures.ts";

const NOW_MS = ASSIGN_AT.getTime() + Duration.toMillis(Duration.days(1));

const planeVector = (cosine: number) =>
  Array.replace(Array.replace(basisVector(3), 0, cosine), 3, Math.sqrt(1 - cosine * cosine));

const VECTORS = [
  tiltedVector(1),
  tiltedVector(0.97),
  tiltedVector(0.93),
  tiltedVector(0.88),
  tiltedVector(0.8),
  tiltedVector(0.7),
  planeVector(0.9),
  planeVector(0.75),
  planeVector(0.6),
  basisVector(5),
  basisVector(6),
  tiltedVector(0.5),
];

const unitKey = (index: number) => `conv:room-${String(index).padStart(2, "0")}`;

const byUnitKey = Order.mapInput(Order.string, (edge: CascadeEdge) => edge.unitKey);

const edgesOf = (unitKeys: ReadonlyArray<string>) =>
  Effect.map(
    loadRoomEdges({
      organizationId: REINTERSECT_ORG_ID,
      roomKey: STORY_UNIT_WORKSPACE_ROOM,
      unitKeys,
      anchorKeys: [],
      nowMs: NOW_MS,
    }),
    ({ edgesByUnit }) =>
      Array.sort(
        Option.getOrElse(Record.get(edgesByUnit, unitKey(0)), () => []),
        byUnitKey,
      ),
  );

describe("loadRoomEdges", () => {
  it.effect(
    "gives an owner the same vote edges whether its room is computed for it alone or in full",
    () =>
      Effect.gen(function* () {
        yield* seedUnits(
          Array.map(VECTORS, (embedding, index) => ({
            sourceKey: unitKey(index),
            sourceId: `room-${index}`,
            embedding,
          })),
        );

        const alone = yield* edgesOf([unitKey(0)]);
        const full = yield* edgesOf([unitKey(0), unitKey(1)]);

        expect(alone.length).toBeGreaterThan(2);
        expect(Array.map(alone, ({ unitKey: key, link }) => [key, link])).toStrictEqual(
          Array.map(full, ({ unitKey: key, link }) => [key, link]),
        );
        expect(
          Array.every(
            Array.zip(alone, full),
            ([owned, expected]) => Math.abs(owned.weight - expected.weight) < 1e-9,
          ),
        ).toBe(true);
      }).pipe(
        Effect.provide(createAllDbsLayer({ seed: true })),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
      ),
    ASSIGN_TEST_TIMEOUT,
  );
});
