import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { ASSIGN_AT, ASSIGN_TEST_TIMEOUT, seedUnits } from "#stories/assign/testFixtures";
import { StoryEmbeddingsTestLayer, StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import { conversationUnitKey } from "#stories/units/types";
import { repairUnitEmbeddings, STORY_SWEEP_REPAIR_LIMIT } from "./repair.ts";
import { STORY_REPAIR_CURSOR_FEED } from "./types.ts";

const RepairTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
  StoryEmbeddingsTestLayer,
);

const unreloadableKey = (index: number) =>
  conversationUnitKey(`repair-gone-${String(index).padStart(3, "0")}`);

const repairCursor = Effect.flatMap(PrismaService, (db) =>
  Effect.map(
    db.storyUnitCursor.findUnique({
      where: {
        organizationId_feed: {
          organizationId: REINTERSECT_ORG_ID,
          feed: STORY_REPAIR_CURSOR_FEED,
        },
      },
      select: { cursor: true },
    }),
    (row) => Option.map(Option.fromNullable(row), ({ cursor }) => cursor),
  ),
);

describe("repairUnitEmbeddings", () => {
  it.effect(
    "pages past units it can't reload instead of retrying the same newest page",
    () =>
      Effect.gen(function* () {
        const repair = repairUnitEmbeddings({
          organizationId: REINTERSECT_ORG_ID,
          horizonMs: ASSIGN_AT.getTime(),
        });

        yield* seedUnits(
          Array.makeBy(STORY_SWEEP_REPAIR_LIMIT + 1, (index) => ({
            sourceKey: unreloadableKey(index),
            sourceId: `repair-gone-${String(index).padStart(3, "0")}`,
          })),
        );

        yield* repair;

        const afterFirst = yield* repairCursor;

        yield* repair;

        const afterSecond = yield* repairCursor;

        yield* repair;

        const afterWrap = yield* repairCursor;

        expect(afterFirst).toStrictEqual(
          Option.some({
            at: ASSIGN_AT.getTime(),
            id: unreloadableKey(STORY_SWEEP_REPAIR_LIMIT - 1),
          }),
        );
        expect(afterSecond).toStrictEqual(Option.none());
        expect(afterWrap).toStrictEqual(afterFirst);
      }).pipe(Effect.provide(RepairTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );
});
