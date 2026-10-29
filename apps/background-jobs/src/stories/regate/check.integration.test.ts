import { describe, expect, it } from "@effect/vitest";
import { AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import { circleStoryGate, conversationSourceKey, pairStoryGate } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { checkStorySourceGates } from "./check.ts";
import { REGATE_STORY_SOURCES_JOB, RegateStorySourcesPayload } from "./contract.ts";
import { makeCirclePrivate, seedRegateStory } from "./testFixtures.ts";

const CheckTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), StorySchedulingTestLayer);

describe("checkStorySourceGates", () => {
  it.effect(
    "requests one regate for each place whose stored gates are wider than they are now",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const stale = yield* Effect.all([
          seedConversation(PUBLIC_CIRCLE_ID),
          seedConversation(PUBLIC_CIRCLE_ID),
        ]);
        const consistent = yield* seedConversation(PRIVATE_CIRCLE_ID);

        yield* seedRegateStory({
          storyId: "story-regate-check",
          sources: [
            ...Array.map(stale, (postId) => ({
              kind: "conversation" as const,
              sourceKey: conversationSourceKey(postId),
              entityId: postId,
              gate: null,
            })),
            {
              kind: "conversation",
              sourceKey: conversationSourceKey(consistent),
              entityId: consistent,
              gate: circleStoryGate(PRIVATE_CIRCLE_ID),
            },
          ],
          citations: [],
        });
        yield* makeCirclePrivate(PUBLIC_CIRCLE_ID);

        yield* checkStorySourceGates;

        const requested = yield* scheduledStoryJobs(
          REGATE_STORY_SOURCES_JOB,
          RegateStorySourcesPayload,
        );

        expect(
          Array.map(requested, ({ payload }) => [payload.organizationId, payload.scope]),
        ).toStrictEqual([[REINTERSECT_ORG_ID, { _tag: "circle", teamId: PUBLIC_CIRCLE_ID }]]);
      }).pipe(Effect.provide(CheckTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "requests a story regate for a gated story holding a source its audience no longer covers",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const covered = yield* seedConversation(PRIVATE_CIRCLE_ID);
        const pairGate = pairStoryGate(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID);

        yield* seedRegateStory({
          storyId: "story-regate-check-drift",
          audienceTeamId: PRIVATE_CIRCLE_ID,
          sources: [
            {
              kind: "conversation",
              sourceKey: conversationSourceKey(covered),
              entityId: covered,
              gate: circleStoryGate(PRIVATE_CIRCLE_ID),
            },
            { kind: "dmWindow", sourceKey: "dm:check-drift", entityId: "dm-1", gate: pairGate },
          ],
          citations: [],
        });
        yield* seedRegateStory({
          storyId: "story-regate-check-covered",
          audienceTeamId: PRIVATE_CIRCLE_ID,
          sources: [
            {
              kind: "conversation",
              sourceKey: conversationSourceKey(covered),
              entityId: covered,
              gate: circleStoryGate(PRIVATE_CIRCLE_ID),
            },
          ],
          citations: [],
        });

        yield* checkStorySourceGates;

        const requested = yield* scheduledStoryJobs(
          REGATE_STORY_SOURCES_JOB,
          RegateStorySourcesPayload,
        );

        expect(Array.map(requested, ({ payload }) => payload.scope)).toStrictEqual([
          { _tag: "story", storyId: "story-regate-check-drift" },
        ]);
      }).pipe(Effect.provide(CheckTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "requests nothing when every stored gate still holds",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const postId = yield* seedConversation(PRIVATE_CIRCLE_ID);

        yield* seedRegateStory({
          storyId: "story-regate-check",
          sources: [
            {
              kind: "conversation",
              sourceKey: conversationSourceKey(postId),
              entityId: postId,
              gate: circleStoryGate(PRIVATE_CIRCLE_ID),
            },
          ],
          citations: [],
        });

        yield* checkStorySourceGates;

        expect(
          yield* scheduledStoryJobs(REGATE_STORY_SOURCES_JOB, RegateStorySourcesPayload),
        ).toStrictEqual([]);
      }).pipe(Effect.provide(CheckTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
