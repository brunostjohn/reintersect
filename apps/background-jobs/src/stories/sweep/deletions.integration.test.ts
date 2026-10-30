import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Layer, Option } from "effect";
import { ASSIGN_TEST_TIMEOUT } from "#stories/assign/testFixtures";
import { StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import { dmWindowUnits } from "#stories/units/dm";
import {
  DM_BASE,
  DM_PAIR,
  dmMessage,
  dmMessageId,
  dmPositionOf,
  dmWindowKeyOf,
} from "#stories/units/dmTestFixtures";
import { upsertStoryUnits } from "#stories/units/upsert";
import { tombstonePage } from "./deletions.ts";

const MINUTE = Duration.toMillis(Duration.minutes(1));

const DAY = Duration.toMillis(Duration.days(1));

const DeletionsTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
);

describe("tombstonePage", () => {
  it.effect(
    "rebuilds an older DM window whose first message was deleted, not only the pair's newest",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const laterAt = DM_BASE + 2 * DAY;
        const deletedAt = DM_BASE + 3 * DAY;

        yield* db.memberChatMessage.createMany({
          data: [
            dmMessage(1, DM_BASE),
            dmMessage(2, DM_BASE + 10 * MINUTE),
            dmMessage(3, DM_BASE + 20 * MINUTE),
            dmMessage(4, laterAt),
            dmMessage(5, laterAt + 10 * MINUTE),
          ],
        });

        const built = yield* dmWindowUnits({
          organizationId: REINTERSECT_ORG_ID,
          pairs: [{ ...DM_PAIR, from: dmPositionOf(1, DM_BASE) }],
          through: dmPositionOf(5, laterAt + 10 * MINUTE),
        });

        yield* upsertStoryUnits(Array.map(built.units, ({ draft }) => draft));
        yield* db.structuringTombstone.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            kind: "dmMessage",
            entityId: dmMessageId(1),
            deletedAt: new Date(deletedAt),
          },
        });

        const page = yield* tombstonePage({
          organizationId: REINTERSECT_ORG_ID,
          after: Option.some({ at: deletedAt - MINUTE, id: "" }),
          limit: 200,
          horizonMs: deletedAt + DAY,
        });
        const orphan = yield* db.storyUnit.findUnique({
          where: {
            organizationId_sourceKey: {
              organizationId: REINTERSECT_ORG_ID,
              sourceKey: dmWindowKeyOf(1),
            },
          },
          select: { id: true },
        });

        expect(Array.map(built.units, ({ draft }) => draft.sourceKey)).toStrictEqual([
          dmWindowKeyOf(1),
          dmWindowKeyOf(4),
        ]);
        expect(Array.map(page.units, ({ draft }) => draft.sourceKey)).toStrictEqual([
          dmWindowKeyOf(2),
          dmWindowKeyOf(4),
        ]);
        expect(page.units[0]?.draft.lastActivityAt).toStrictEqual(new Date(DM_BASE + 20 * MINUTE));
        expect(orphan).toBeNull();
      }).pipe(Effect.provide(DeletionsTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );
});
