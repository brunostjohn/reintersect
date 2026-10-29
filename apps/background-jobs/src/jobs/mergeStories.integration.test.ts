import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Cause, ConfigProvider, Effect, Layer, Option } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import { mergeDoc, pointMergeAt, seedMergeWorld } from "#stories/merge/testFixtures";
import { MergeStories } from "./mergeStories.ts";

const MergeStoriesTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
);

const storiesJobsOff = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["STORIES_JOBS", "false"]])),
);

const mergedInto = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.map(
      db.story.findUniqueOrThrow({ where: { id: storyId }, select: { mergedIntoStoryId: true } }),
      ({ mergedIntoStoryId }) => mergedIntoStoryId,
    ),
  );

describe("MergeStories", () => {
  it.effect(
    "merges a person's pick even while the stories kill switch is off",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedMergeWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* memory.seed({ storyId: world.workspaceId, doc: mergeDoc("Digest windows") });
        yield* memory.seed({ storyId: world.circleId, doc: mergeDoc("Digest rollout") });
        yield* pointMergeAt(world.circleId, world.workspaceId);

        yield* MergeStories.run(
          {
            organizationId: REINTERSECT_ORG_ID,
            storyId: world.circleId,
            intoStoryId: world.workspaceId,
            requestedByMemberId: BRUNO_MEMBER_ID,
          },
          Option.none(),
        ).pipe(Effect.provide(memory.layer), storiesJobsOff);

        const sources = yield* db.storySource.count({ where: { storyId: world.workspaceId } });

        expect(yield* memory.requests).toHaveLength(1);
        expect(sources).toBe(3);
        expect(yield* mergedInto(world.circleId)).toBe(world.workspaceId);
      }).pipe(Effect.provide(MergeStoriesTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "lets go of the story after the last attempt fails",
    () =>
      Effect.gen(function* () {
        const world = yield* seedMergeWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* pointMergeAt(world.circleId, world.workspaceId);

        yield* Effect.provide(
          MergeStories.onFinalFailure?.(
            {
              organizationId: REINTERSECT_ORG_ID,
              storyId: world.circleId,
              intoStoryId: world.workspaceId,
              requestedByMemberId: BRUNO_MEMBER_ID,
            },
            Cause.die("boom"),
          ) ?? Effect.void,
          memory.layer,
        );

        expect(yield* mergedInto(world.circleId)).toBeNull();
      }).pipe(Effect.provide(MergeStoriesTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
