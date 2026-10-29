import type { Prisma } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { conversationSourceKey } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Order } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import { RetractMemoriesDefinition } from "#jobDefinitions/retractMemories";
import {
  ACCESS_TEST_TIMEOUT,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { runRegate } from "./run.ts";
import { makeCirclePrivate, seedRegateStory } from "./testFixtures.ts";

const MemoryFactsTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
);

const WORKSPACE_STORY_ID = "story-regate-memory-workspace";

const CIRCLE_STORY_ID = "story-regate-memory-circle";

const OBSERVED_AT = new Date("2026-10-20T09:00:00.000Z");

const WORKSPACE_SCOPE = { scopeKind: "workspace", scopeKey: "workspace" } as const;

const CIRCLE_SCOPE = {
  scopeKind: "circle",
  scopeKey: `circle:${PUBLIC_CIRCLE_ID}`,
  teamId: PUBLIC_CIRCLE_ID,
} as const;

interface MemoryFactFixture {
  readonly id: string;
  readonly storyId: string;
  readonly scope: typeof WORKSPACE_SCOPE | typeof CIRCLE_SCOPE;
  readonly provenance: Omit<
    Prisma.AgentMemoryProvenanceUncheckedCreateWithoutMemoryInput,
    "observedAt"
  >;
}

const seedMemoryFact = Effect.fn("test.regate.seedMemoryFact")(function* ({
  id,
  storyId,
  scope,
  provenance,
}: MemoryFactFixture) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      ...scope,
      kind: "knowledge",
      text: `Memory ${id}.`,
      contentHash: id,
      provenance: { create: { ...provenance, observedAt: OBSERVED_AT } },
    },
  });
  yield* db.storyMemoryFact.create({ data: { storyId, memoryId: id } });
});

describe("runRegate memory facts", () => {
  it.effect(
    "retracts story memory facts drawn from a source that went private when they reach wider",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const memory = yield* makeStoryCollabClientMemory;

        yield* seedAccessWorld;

        const postId = yield* seedConversation(PUBLIC_CIRCLE_ID);
        const replyId = `${postId}-reply`;
        const sourceKey = conversationSourceKey(postId);
        const conversationSource = {
          kind: "conversation" as const,
          sourceKey,
          entityId: postId,
          gate: null,
        };

        yield* db.teamMessageBoardPostComment.create({
          data: { id: replyId, postId, authorId: FABIA_MEMBER_ID, content: textDocument("Yes.") },
        });
        yield* seedRegateStory({
          storyId: WORKSPACE_STORY_ID,
          sources: [conversationSource],
          citations: [["p1", "conversation", postId]],
        });
        yield* seedRegateStory({
          storyId: CIRCLE_STORY_ID,
          audienceTeamId: PUBLIC_CIRCLE_ID,
          sources: [conversationSource],
          citations: [],
        });
        yield* db.storySteer.create({
          data: {
            id: "steer-regate-memory",
            organizationId: REINTERSECT_ORG_ID,
            storyId: WORKSPACE_STORY_ID,
            kind: "edit",
            blockId: "p1",
          },
        });
        yield* Effect.forEach(
          [
            {
              id: "memory-workspace-reply",
              storyId: WORKSPACE_STORY_ID,
              scope: WORKSPACE_SCOPE,
              provenance: { sourceKind: "reply", sourceKey: `reply:${replyId}`, replyId },
            },
            {
              id: "memory-circle-in-circle-story",
              storyId: CIRCLE_STORY_ID,
              scope: CIRCLE_SCOPE,
              provenance: { sourceKind: "post", sourceKey: `post:${postId}`, postId },
            },
            {
              id: "memory-circle-in-workspace-story",
              storyId: WORKSPACE_STORY_ID,
              scope: CIRCLE_SCOPE,
              provenance: { sourceKind: "post", sourceKey: `post:${postId}`, postId },
            },
            {
              id: "memory-workspace-steer",
              storyId: WORKSPACE_STORY_ID,
              scope: WORKSPACE_SCOPE,
              provenance: {
                sourceKind: "storyEdit",
                sourceKey: "storyEdit:steer-regate-memory",
                storyId: WORKSPACE_STORY_ID,
                storySteerId: "steer-regate-memory",
              },
            },
            {
              id: "memory-circle-steer",
              storyId: WORKSPACE_STORY_ID,
              scope: CIRCLE_SCOPE,
              provenance: {
                sourceKind: "storyEdit",
                sourceKey: "storyEdit:steer-regate-memory:circle",
                storyId: WORKSPACE_STORY_ID,
                storySteerId: "steer-regate-memory",
              },
            },
            {
              id: "memory-workspace-unrelated",
              storyId: WORKSPACE_STORY_ID,
              scope: WORKSPACE_SCOPE,
              provenance: { sourceKind: "manual", sourceKey: "manual:unrelated" },
            },
          ] satisfies ReadonlyArray<MemoryFactFixture>,
          seedMemoryFact,
        );
        yield* db.teamMember.deleteMany({
          where: { teamId: PUBLIC_CIRCLE_ID, memberId: AUSTIN_MEMBER_ID },
        });
        yield* makeCirclePrivate(PUBLIC_CIRCLE_ID);

        yield* runRegate({
          organizationId: REINTERSECT_ORG_ID,
          scope: { _tag: "circle", teamId: PUBLIC_CIRCLE_ID },
          requestKey: "regate-memory-1",
        }).pipe(Effect.provide(memory.layer));

        const kept = yield* db.storyMemoryFact.findMany({ select: { memoryId: true } });
        const retirements = yield* scheduledStoryJobs(
          "retract-memories",
          RetractMemoriesDefinition.payload,
        );

        expect(
          Array.sort(
            Array.map(kept, ({ memoryId }) => memoryId),
            Order.string,
          ),
        ).toStrictEqual(["memory-circle-in-circle-story", "memory-workspace-unrelated"]);
        expect(Array.map(retirements, ({ payload }) => payload)).toStrictEqual([
          { organizationId: REINTERSECT_ORG_ID, memoryIds: ["memory-workspace-steer"] },
        ]);
        expect(yield* db.agentMemory.count({ where: { id: { startsWith: "memory-" } } })).toBe(6);
      }).pipe(Effect.provide(MemoryFactsTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
