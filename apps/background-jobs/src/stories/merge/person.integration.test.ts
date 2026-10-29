import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Order } from "effect";
import { ACCESS_TEST_TIMEOUT, PRIVATE_CIRCLE_ID } from "#stories/access/testFixtures";
import { StoryCollabNotFoundError } from "#stories/collab/errors";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { WRITE_STORY_JOB, WriteStoryPayload } from "#stories/jobs/contract";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { conversationUnitKey } from "#stories/units/types";
import { personMergeWriteId, runPersonMerge } from "./person.ts";
import { revertPersonMerge } from "./revert.ts";
import {
  MERGE_CIRCLE,
  MERGE_PAIR,
  mergeDoc,
  pointMergeAt,
  seedMergeWorld,
} from "./testFixtures.ts";
import { StoryMergeOutcome } from "./types.ts";

const PersonMergeTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
);

const bySourceKey = Order.mapInput(
  Order.string,
  (row: { readonly sourceKey: string }) => row.sourceKey,
);

const merge = (storyId: string, intoStoryId: string) =>
  runPersonMerge({
    organizationId: REINTERSECT_ORG_ID,
    storyId,
    intoStoryId,
    requestedByMemberId: BRUNO_MEMBER_ID,
  });

const mergedInto = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.map(
      db.story.findUniqueOrThrow({ where: { id: storyId }, select: { mergedIntoStoryId: true } }),
      ({ mergedIntoStoryId }) => mergedIntoStoryId,
    ),
  );

const hasPrivateSection = (gate: string | null) => (doc: Node) =>
  Array.some(
    doc.children,
    (block) =>
      block.type.name === STORY_NODE.privateSection && (gate === null || block.attrs.gate === gate),
  );

describe("runPersonMerge", () => {
  it.effect(
    "absorbs a circle story into the workspace story a person picked, under the circle gate",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedMergeWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* memory.seed({ storyId: world.workspaceId, doc: mergeDoc("Digest windows") });
        yield* memory.seed({ storyId: world.circleId, doc: mergeDoc("Digest rollout") });
        yield* pointMergeAt(world.circleId, world.workspaceId);

        const outcome = yield* merge(world.circleId, world.workspaceId).pipe(
          Effect.provide(memory.layer),
        );

        const requests = yield* memory.requests;
        const core = yield* memory.core(world.workspaceId);
        const sources = yield* db.storySource.findMany({
          where: { storyId: world.workspaceId },
          select: { sourceKey: true, gateKind: true, gateKey: true, gateTeamId: true },
        });
        const steers = yield* db.storySteer.findMany({
          where: { storyId: world.workspaceId },
          orderBy: { createdAt: "asc" },
          select: { kind: true, gateKey: true },
        });
        const writes = yield* scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload);

        expect(outcome).toStrictEqual(StoryMergeOutcome.Merged({ sources: 2, steers: 2 }));
        expect(requests).toStrictEqual([
          {
            _tag: "write",
            storyId: world.workspaceId,
            request: {
              origin: {
                kind: "agent",
                writeId: personMergeWriteId({
                  storyId: world.circleId,
                  intoStoryId: world.workspaceId,
                  requestId: Option.none(),
                }),
                passGate: MERGE_CIRCLE,
                revisionId: null,
                steerId: null,
                requestedByMemberId: BRUNO_MEMBER_ID,
              },
              ops: [{ _tag: "absorbStory", fromStoryId: world.circleId, gate: MERGE_CIRCLE }],
              durability: "persisted",
            },
          },
        ]);
        expect(Option.map(core, hasPrivateSection(MERGE_CIRCLE))).toStrictEqual(Option.some(true));
        expect(Array.sort(sources, bySourceKey)).toStrictEqual(
          Array.sort(
            [
              {
                sourceKey: conversationUnitKey(world.w1),
                gateKind: "story",
                gateKey: STORY_UNGATED_KEY,
                gateTeamId: null,
              },
              {
                sourceKey: conversationUnitKey(world.w2),
                gateKind: "circle",
                gateKey: MERGE_CIRCLE,
                gateTeamId: PRIVATE_CIRCLE_ID,
              },
              {
                sourceKey: conversationUnitKey(world.s1),
                gateKind: "circle",
                gateKey: MERGE_CIRCLE,
                gateTeamId: PRIVATE_CIRCLE_ID,
              },
            ],
            bySourceKey,
          ),
        );
        expect(steers).toStrictEqual([
          { kind: "rename", gateKey: MERGE_CIRCLE },
          { kind: "edit", gateKey: MERGE_PAIR },
        ]);
        expect(Array.map(writes, ({ payload }) => payload)).toMatchObject([
          { storyId: world.workspaceId, reason: "window", urgency: "urgent" },
        ]);
      }).pipe(Effect.provide(PersonMergeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "merges two stories with one audience without wrapping anything",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedMergeWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* memory.seed({ storyId: world.workspaceId, doc: mergeDoc("Digest windows") });
        yield* memory.seed({ storyId: world.otherWorkspaceId, doc: mergeDoc("Digest emails") });
        yield* pointMergeAt(world.otherWorkspaceId, world.workspaceId);

        const outcome = yield* merge(world.otherWorkspaceId, world.workspaceId).pipe(
          Effect.provide(memory.layer),
        );

        const requests = yield* memory.requests;
        const core = yield* memory.core(world.workspaceId);
        const steers = yield* db.storySteer.findMany({
          where: { storyId: world.workspaceId },
          select: { kind: true, gateKey: true },
        });
        const gated = yield* db.storySource.count({
          where: { storyId: world.workspaceId, gateKind: { not: "story" } },
        });

        expect(outcome).toStrictEqual(StoryMergeOutcome.Merged({ sources: 1, steers: 1 }));
        expect(requests).toMatchObject([
          {
            request: {
              origin: { passGate: null },
              ops: [{ _tag: "absorbStory", fromStoryId: world.otherWorkspaceId, gate: null }],
            },
          },
        ]);
        expect(Option.map(core, hasPrivateSection(null))).toStrictEqual(Option.some(false));
        expect(steers).toStrictEqual([{ kind: "rename", gateKey: STORY_UNGATED_KEY }]);
        expect(gated).toBe(0);
      }).pipe(Effect.provide(PersonMergeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "copies sources, steers and the theme profile once when the job runs again",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedMergeWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* memory.seed({ storyId: world.workspaceId, doc: mergeDoc("Digest windows") });
        yield* memory.seed({ storyId: world.circleId, doc: mergeDoc("Digest rollout") });
        yield* pointMergeAt(world.circleId, world.workspaceId);

        const first = yield* merge(world.circleId, world.workspaceId).pipe(
          Effect.provide(memory.layer),
        );
        const again = yield* merge(world.circleId, world.workspaceId).pipe(
          Effect.provide(memory.layer),
        );

        const sources = yield* db.storySource.count({ where: { storyId: world.workspaceId } });
        const steers = yield* db.storySteer.count({ where: { storyId: world.workspaceId } });
        const profile = yield* db.storyThemeProfile.findUniqueOrThrow({
          where: { storyId: world.workspaceId },
        });
        const sourceProfile = yield* db.storyThemeProfile.findUnique({
          where: { storyId: world.circleId },
        });

        expect(first).toStrictEqual(StoryMergeOutcome.Merged({ sources: 2, steers: 2 }));
        expect(again).toStrictEqual(StoryMergeOutcome.Merged({ sources: 0, steers: 0 }));
        expect(sources).toBe(3);
        expect(steers).toBe(2);
        expect(profile).toMatchObject({ centroid: [0.5, 0.5], unitCount: 4 });
        expect(sourceProfile).toBeNull();
      }).pipe(Effect.provide(PersonMergeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "skips without sending when the story was merged into a different story",
    () =>
      Effect.gen(function* () {
        const world = yield* seedMergeWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* pointMergeAt(world.circleId, world.otherWorkspaceId);

        const outcome = yield* merge(world.circleId, world.workspaceId).pipe(
          Effect.provide(memory.layer),
        );

        expect(outcome).toStrictEqual(StoryMergeOutcome.Skipped({ reason: "alreadyMerged" }));
        expect(yield* memory.requests).toStrictEqual([]);
      }).pipe(Effect.provide(PersonMergeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "never sends a merge of the workspace into a narrower story",
    () =>
      Effect.gen(function* () {
        const world = yield* seedMergeWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* pointMergeAt(world.workspaceId, world.circleId);

        const intoCircle = yield* merge(world.workspaceId, world.circleId).pipe(
          Effect.provide(memory.layer),
        );
        const intoItself = yield* merge(world.circleId, world.circleId).pipe(
          Effect.provide(memory.layer),
        );

        expect(intoCircle).toStrictEqual(StoryMergeOutcome.Skipped({ reason: "narrowerTarget" }));
        expect(intoItself).toStrictEqual(StoryMergeOutcome.Skipped({ reason: "sameStory" }));
        expect(yield* memory.requests).toStrictEqual([]);
        expect(yield* mergedInto(world.workspaceId)).toBeNull();
      }).pipe(Effect.provide(PersonMergeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "fails so the job retries when the target's owner can't take the absorb",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedMergeWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* pointMergeAt(world.circleId, world.workspaceId);

        const failure = yield* merge(world.circleId, world.workspaceId).pipe(
          Effect.provide(memory.layer),
          Effect.flip,
        );
        const sources = yield* db.storySource.count({ where: { storyId: world.workspaceId } });
        const writes = yield* scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload);

        expect(failure).toStrictEqual(new StoryCollabNotFoundError({ storyId: world.workspaceId }));
        expect(sources).toBe(1);
        expect(writes).toStrictEqual([]);
        expect(yield* mergedInto(world.circleId)).toBe(world.workspaceId);
      }).pipe(Effect.provide(PersonMergeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "absorbs into the live end when the picked story was merged on since",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedMergeWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* memory.seed({ storyId: world.otherWorkspaceId, doc: mergeDoc("Digest emails") });
        yield* memory.seed({ storyId: world.circleId, doc: mergeDoc("Digest rollout") });
        yield* pointMergeAt(world.workspaceId, world.otherWorkspaceId);
        yield* pointMergeAt(world.circleId, world.workspaceId);

        const outcome = yield* merge(world.circleId, world.workspaceId).pipe(
          Effect.provide(memory.layer),
        );

        const requests = yield* memory.requests;
        const intoPicked = yield* db.storySource.count({ where: { storyId: world.workspaceId } });

        expect(outcome).toStrictEqual(StoryMergeOutcome.Merged({ sources: 1, steers: 2 }));
        expect(requests).toMatchObject([
          {
            storyId: world.otherWorkspaceId,
            request: {
              origin: {
                writeId: personMergeWriteId({
                  storyId: world.circleId,
                  intoStoryId: world.otherWorkspaceId,
                  requestId: Option.none(),
                }),
                passGate: MERGE_CIRCLE,
              },
              ops: [{ _tag: "absorbStory", fromStoryId: world.circleId, gate: MERGE_CIRCLE }],
            },
          },
        ]);
        expect(intoPicked).toBe(1);
        expect(yield* mergedInto(world.circleId)).toBe(world.otherWorkspaceId);
      }).pipe(Effect.provide(PersonMergeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "writes under the newest merge request, so asking again after a revert isn't a replay",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const world = yield* seedMergeWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* memory.seed({ storyId: world.workspaceId, doc: mergeDoc("Digest windows") });
        yield* memory.seed({ storyId: world.circleId, doc: mergeDoc("Digest rollout") });
        yield* db.storySteer.createMany({
          data: Array.map(
            [
              { id: "merge-ask-first", createdAt: new Date("2026-10-20T09:00:00.000Z") },
              { id: "merge-ask-again", createdAt: new Date("2026-10-21T09:00:00.000Z") },
            ],
            ({ id, createdAt }) => ({
              id,
              organizationId: REINTERSECT_ORG_ID,
              storyId: world.circleId,
              kind: "merge" as const,
              memberId: BRUNO_MEMBER_ID,
              relatedStoryId: world.workspaceId,
              createdAt,
            }),
          ),
        });
        yield* pointMergeAt(world.circleId, world.workspaceId);

        yield* merge(world.circleId, world.workspaceId).pipe(Effect.provide(memory.layer));

        expect(yield* memory.requests).toMatchObject([
          {
            storyId: world.workspaceId,
            request: {
              origin: {
                writeId: personMergeWriteId({
                  storyId: world.circleId,
                  intoStoryId: world.workspaceId,
                  requestId: Option.some("merge-ask-again"),
                }),
              },
            },
          },
        ]);
      }).pipe(Effect.provide(PersonMergeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "lets go of the story when the owner rejects the absorb or the chain is broken",
    () =>
      Effect.gen(function* () {
        const world = yield* seedMergeWorld;
        const memory = yield* makeStoryCollabClientMemory;

        yield* memory.seed({ storyId: world.workspaceId, doc: mergeDoc("Digest windows") });
        yield* pointMergeAt(world.circleId, world.workspaceId);

        const rejected = yield* merge(world.circleId, world.workspaceId).pipe(
          Effect.provide(memory.layer),
        );
        const releasedAfterRejection = yield* mergedInto(world.circleId);

        yield* pointMergeAt(world.workspaceId, world.otherWorkspaceId);
        yield* pointMergeAt(world.otherWorkspaceId, world.workspaceId);
        yield* pointMergeAt(world.circleId, world.workspaceId);

        const broken = yield* merge(world.circleId, world.workspaceId).pipe(
          Effect.provide(memory.layer),
        );

        expect(rejected).toStrictEqual(StoryMergeOutcome.Rejected({ reason: "blockNotFound" }));
        expect(releasedAfterRejection).toBeNull();
        expect(broken).toStrictEqual(StoryMergeOutcome.Skipped({ reason: "missing" }));
        expect(yield* mergedInto(world.circleId)).toBeNull();
        expect(yield* memory.requests).toHaveLength(1);
      }).pipe(Effect.provide(PersonMergeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "only lets go of a story that still points at the story the person picked",
    () =>
      Effect.gen(function* () {
        const world = yield* seedMergeWorld;

        const revert = revertPersonMerge({
          organizationId: REINTERSECT_ORG_ID,
          storyId: world.circleId,
          intoStoryId: world.workspaceId,
          reason: "failed",
        });

        yield* pointMergeAt(world.circleId, world.otherWorkspaceId);
        yield* revert;

        const pointedElsewhere = yield* mergedInto(world.circleId);

        yield* pointMergeAt(world.circleId, world.workspaceId);
        yield* revert;

        expect(pointedElsewhere).toBe(world.otherWorkspaceId);
        expect(yield* mergedInto(world.circleId)).toBeNull();
      }).pipe(Effect.provide(PersonMergeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
