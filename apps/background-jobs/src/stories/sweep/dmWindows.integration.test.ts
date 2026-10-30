import type { StoryUnitFeedCursor } from "#stories/units/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Layer, Option } from "effect";
import { ASSIGN_TEST_TIMEOUT, seedStory } from "#stories/assign/testFixtures";
import { WRITE_STORY_JOB, WriteStoryPayload } from "#stories/jobs/contract";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import {
  DM_BASE,
  DM_PAIR,
  dmMessage,
  dmMessageId,
  dmWindowKeyOf,
  linkDmImport,
} from "#stories/units/dmTestFixtures";
import { dmPairUnitKeyPrefix } from "#stories/units/types";
import { upsertStoryUnits } from "#stories/units/upsert";
import { dmWindowSweepPage } from "./dmWindows.ts";

const MINUTE = Duration.toMillis(Duration.minutes(1));

const HOUR = Duration.toMillis(Duration.hours(1));

const DAY = Duration.toMillis(Duration.days(1));

const STORY_ID = "dm-superseded-story";

const DmWindowsTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
);

const sweepPage = (after: Option.Option<StoryUnitFeedCursor>) =>
  dmWindowSweepPage({ organizationId: REINTERSECT_ORG_ID, after, limit: 200 });

describe("dmWindowSweepPage", () => {
  it.effect(
    "drops a later live window that imported history now opens and marks its story for a rewrite",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const imported = [
          dmMessage(1, DM_BASE - 2 * HOUR),
          dmMessage(2, DM_BASE - 2 * HOUR + 10 * MINUTE),
        ];

        yield* db.memberChatMessage.createMany({
          data: [dmMessage(3, DM_BASE), dmMessage(4, DM_BASE + 10 * MINUTE)],
        });

        const first = yield* sweepPage(Option.some({ at: DM_BASE - 1, id: "" }));

        yield* upsertStoryUnits(Array.map(first.units, ({ draft }) => draft));
        yield* seedStory(STORY_ID);
        yield* db.storySource.create({
          data: {
            storyId: STORY_ID,
            organizationId: REINTERSECT_ORG_ID,
            kind: "dmWindow",
            sourceKey: dmWindowKeyOf(3),
            dmMemberAId: DM_PAIR.memberAId,
            dmMemberBId: DM_PAIR.memberBId,
            dmFirstMessageId: dmMessageId(3),
            assignedBy: "person",
            assignedRule: "person",
            state: "active",
            occurredAt: new Date(DM_BASE),
            lastActivityAt: new Date(DM_BASE + 10 * MINUTE),
          },
        });
        yield* db.memberChatMessage.createMany({ data: imported });
        yield* linkDmImport({ messages: imported, materializedAt: DM_BASE + DAY });

        const second = yield* sweepPage(first.cursor);

        yield* upsertStoryUnits(Array.map(second.units, ({ draft }) => draft));

        const windows = yield* db.storyUnit.findMany({
          where: {
            organizationId: REINTERSECT_ORG_ID,
            kind: "dmWindow",
            sourceKey: {
              startsWith: dmPairUnitKeyPrefix(DM_PAIR.memberAId, DM_PAIR.memberBId),
            },
          },
          orderBy: { startedAt: "asc" },
          select: { sourceKey: true, lastActivityAt: true },
        });
        const source = yield* db.storySource.findFirstOrThrow({
          where: { storyId: STORY_ID, sourceKey: dmWindowKeyOf(3) },
          select: { state: true },
        });
        const writes = yield* scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload);

        expect(Array.map(first.units, ({ draft }) => draft.sourceKey)).toStrictEqual([
          dmWindowKeyOf(3),
        ]);
        expect(windows).toStrictEqual([
          { sourceKey: dmWindowKeyOf(1), lastActivityAt: new Date(DM_BASE + 10 * MINUTE) },
        ]);
        expect(source.state).toBe("gone");
        expect(
          Array.map(writes, ({ payload }) => [payload.storyId, payload.urgency]),
        ).toStrictEqual([[STORY_ID, "normal"]]);
      }).pipe(Effect.provide(DmWindowsTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );
});
