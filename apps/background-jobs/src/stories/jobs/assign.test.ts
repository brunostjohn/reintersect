import type { CascadeOutcome } from "#stories/assign/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, HashMap, Order, TestClock } from "effect";
import { applyCascadeOutcome } from "./assign.ts";
import {
  DETECT_STORY_THEMES_JOB,
  DetectStoryThemesPayload,
  WRITE_STORY_JOB,
  WriteStoryPayload,
} from "./contract.ts";
import { readRejudge } from "./pool.ts";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "./testFixtures.ts";

const ORGANIZATION_ID = "org-assign";

const ROOM = "workspace";

const START = Date.parse("2026-10-24T09:00:00.000Z");

const outcome = (patch: Partial<CascadeOutcome>) => ({
  assignments: [],
  windowSignals: [],
  rejudge: [],
  poolGrowth: HashMap.empty<string, number>(),
  ...patch,
});

const apply = (patch: Partial<CascadeOutcome>) =>
  applyCascadeOutcome({ organizationId: ORGANIZATION_ID, roomKey: ROOM, outcome: outcome(patch) });

const detections = scheduledStoryJobs(DETECT_STORY_THEMES_JOB, DetectStoryThemesPayload);

describe("applyCascadeOutcome", () => {
  it.effect("marks every signalled story dirty with its urgency", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(START);
      yield* apply({
        windowSignals: [
          { storyId: "story-a", urgency: "urgent" },
          { storyId: "story-b", urgency: "normal" },
        ],
      });

      const writes = yield* scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload);

      expect(Array.map(writes, ({ payload }) => [payload.storyId, payload.urgency])).toStrictEqual([
        ["story-a", "urgent"],
        ["story-b", "normal"],
      ]);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );

  it.effect("requests a pool detection once the room pools three units", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(START);
      yield* apply({ poolGrowth: HashMap.make([ROOM, 2]) });

      const before = yield* detections;

      yield* apply({ poolGrowth: HashMap.make([ROOM, 0]) });
      yield* apply({ poolGrowth: HashMap.make([ROOM, 1]) });

      const after = yield* detections;

      expect(before).toStrictEqual([]);
      expect(Array.map(after, ({ payload }) => payload)).toStrictEqual([
        { organizationId: ORGANIZATION_ID, roomKey: ROOM, trigger: "pool" },
      ]);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );

  it.effect("keeps drifting units for the nightly re-judge", () =>
    Effect.gen(function* () {
      yield* apply({ rejudge: ["conv:drift-1", "conv:drift-2"] });
      yield* apply({ rejudge: ["conv:drift-2"] });

      const kept = yield* readRejudge({ organizationId: ORGANIZATION_ID, roomKey: ROOM });

      expect(Array.sort(kept, Order.string)).toStrictEqual(["conv:drift-1", "conv:drift-2"]);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );
});
