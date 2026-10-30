import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Layer, Option } from "effect";
import { ASSIGN_AT, ASSIGN_TEST_TIMEOUT, seedUnits } from "#stories/assign/testFixtures";
import { StoryEmbeddingsTestLayer, StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import { dmWindowUnits } from "#stories/units/dm";
import {
  DM_BASE,
  DM_PAIR,
  dmMessage,
  dmPositionOf,
  dmWindowKeyOf,
} from "#stories/units/dmTestFixtures";
import { conversationUnitKey } from "#stories/units/types";
import { upsertStoryUnits } from "#stories/units/upsert";
import { repairUnitEmbeddings, STORY_SWEEP_REPAIR_LIMIT } from "./repair.ts";
import { STORY_REPAIR_CURSOR_FEED } from "./types.ts";

const MINUTE = Duration.toMillis(Duration.minutes(1));

const DAY = Duration.toMillis(Duration.days(1));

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

  it.effect(
    "reloads a DM window older than the pair's newest so its embedding is repaired",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const laterAt = DM_BASE + 2 * DAY;

        yield* db.memberChatMessage.createMany({
          data: [
            dmMessage(1, DM_BASE),
            dmMessage(2, DM_BASE + 10 * MINUTE),
            dmMessage(3, laterAt),
            dmMessage(4, laterAt + 10 * MINUTE),
          ],
        });

        const built = yield* dmWindowUnits({
          organizationId: REINTERSECT_ORG_ID,
          pairs: [{ ...DM_PAIR, from: dmPositionOf(1, DM_BASE) }],
          through: dmPositionOf(4, laterAt + 10 * MINUTE),
        });

        yield* upsertStoryUnits(Array.map(built.units, ({ draft }) => draft));
        yield* repairUnitEmbeddings({
          organizationId: REINTERSECT_ORG_ID,
          horizonMs: laterAt + DAY,
        });

        const repaired = yield* db.storyUnit.findMany({
          where: {
            organizationId: REINTERSECT_ORG_ID,
            sourceKey: { in: [dmWindowKeyOf(1), dmWindowKeyOf(3)] },
          },
          orderBy: { startedAt: "asc" },
          select: { sourceKey: true, embedding: true },
        });

        expect(
          Array.map(repaired, ({ sourceKey, embedding }) => [sourceKey, embedding.length > 0]),
        ).toStrictEqual([
          [dmWindowKeyOf(1), true],
          [dmWindowKeyOf(3), true],
        ]);
      }).pipe(Effect.provide(RepairTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );
});
