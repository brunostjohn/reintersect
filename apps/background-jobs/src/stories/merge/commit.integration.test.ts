import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { commitMerge } from "./commit.ts";
import { MERGE_CIRCLE, pointMergeAt, seedMergeWorld } from "./testFixtures.ts";
import { MergeCommit } from "./types.ts";

describe("commitMerge", () => {
  it.effect(
    "accepts a source a person already pointed at the target",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedMergeWorld;

        yield* pointMergeAt(world.circleId, world.workspaceId);

        const committed = yield* commitMerge({
          organizationId: REINTERSECT_ORG_ID,
          storyId: world.circleId,
          chain: [world.workspaceId],
          gate: MERGE_CIRCLE,
        });
        const sources = yield* db.storySource.count({ where: { storyId: world.workspaceId } });
        const story = yield* db.story.findUniqueOrThrow({
          where: { id: world.circleId },
          select: { mergedIntoStoryId: true },
        });

        expect(committed).toStrictEqual(MergeCommit.Committed({ sources: 2, steers: 2 }));
        expect(sources).toBe(3);
        expect(story.mergedIntoStoryId).toBe(world.workspaceId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "copies into the live end of the chain when the source points earlier on it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedMergeWorld;

        yield* pointMergeAt(world.circleId, world.workspaceId);

        const committed = yield* commitMerge({
          organizationId: REINTERSECT_ORG_ID,
          storyId: world.circleId,
          chain: [world.workspaceId, world.otherWorkspaceId],
          gate: MERGE_CIRCLE,
        });
        const intoWorkspace = yield* db.storySource.count({
          where: { storyId: world.workspaceId },
        });
        const intoLiveEnd = yield* db.storySource.count({
          where: { storyId: world.otherWorkspaceId },
        });
        const story = yield* db.story.findUniqueOrThrow({
          where: { id: world.circleId },
          select: { mergedIntoStoryId: true },
        });

        expect(committed).toStrictEqual(MergeCommit.Committed({ sources: 1, steers: 2 }));
        expect(intoWorkspace).toBe(1);
        expect(intoLiveEnd).toBe(3);
        expect(story.mergedIntoStoryId).toBe(world.otherWorkspaceId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "blocks a source merged into a different story and copies nothing",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedMergeWorld;

        yield* pointMergeAt(world.circleId, world.otherWorkspaceId);

        const committed = yield* commitMerge({
          organizationId: REINTERSECT_ORG_ID,
          storyId: world.circleId,
          chain: [world.workspaceId],
          gate: MERGE_CIRCLE,
        });
        const sources = yield* db.storySource.count({ where: { storyId: world.workspaceId } });
        const steers = yield* db.storySteer.count({ where: { storyId: world.workspaceId } });
        const profile = yield* db.storyThemeProfile.findUniqueOrThrow({
          where: { storyId: world.workspaceId },
        });
        const story = yield* db.story.findUniqueOrThrow({
          where: { id: world.circleId },
          select: { mergedIntoStoryId: true },
        });

        expect(committed).toStrictEqual(MergeCommit.Blocked({ reason: "alreadyMerged" }));
        expect(sources).toBe(1);
        expect(steers).toBe(0);
        expect(profile).toMatchObject({ centroid: [1, 0], unitCount: 2 });
        expect(story.mergedIntoStoryId).toBe(world.otherWorkspaceId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "folds the merged story's theme profile into the target once when the commit runs again",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedMergeWorld;
        const merge = commitMerge({
          organizationId: REINTERSECT_ORG_ID,
          storyId: world.circleId,
          chain: [world.workspaceId],
          gate: MERGE_CIRCLE,
        });

        const first = yield* merge;
        const again = yield* merge;
        const sources = yield* db.storySource.count({ where: { storyId: world.workspaceId } });
        const steers = yield* db.storySteer.count({ where: { storyId: world.workspaceId } });
        const profiles = yield* db.storyThemeProfile.findMany({
          where: { storyId: { in: [world.workspaceId, world.circleId] } },
          select: { storyId: true, centroid: true, unitCount: true },
        });

        expect(first).toStrictEqual(MergeCommit.Committed({ sources: 2, steers: 2 }));
        expect(again).toStrictEqual(MergeCommit.Committed({ sources: 0, steers: 0 }));
        expect(sources).toBe(3);
        expect(steers).toBe(2);
        expect(profiles).toStrictEqual([
          { storyId: world.workspaceId, centroid: [0.5, 0.5], unitCount: 4 },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "blocks a story that isn't in the workspace",
    () =>
      Effect.gen(function* () {
        const world = yield* seedMergeWorld;

        const committed = yield* commitMerge({
          organizationId: REINTERSECT_ORG_ID,
          storyId: "story-that-isnt-there",
          chain: [world.workspaceId],
          gate: null,
        });

        expect(committed).toStrictEqual(MergeCommit.Blocked({ reason: "missing" }));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
