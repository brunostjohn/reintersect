import type { CandidateStory } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  agentChatStoryGate,
  circleStoryGate,
  pairStoryGate,
  StoryAudience,
} from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, HashSet, Option, Order } from "effect";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CHAT_ID,
  PRIVATE_CIRCLE_ID,
  SOLO_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";
import { loadCandidateStories } from "./candidates.ts";
import { ASSIGN_AT, seedStory, sourceRow } from "./testFixtures.ts";

const [PAIR_A, PAIR_B] = Array.sort([BRUNO_MEMBER_ID, FABIA_MEMBER_ID], Order.string);

const [OTHER_PAIR_A, OTHER_PAIR_B] = Array.sort([BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID], Order.string);

const seedStories = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedStory("ws-live");
  yield* seedStory("ws-dismissed", { dismissedAt: ASSIGN_AT });
  yield* seedStory("ws-merged", { mergedIntoStoryId: "ws-live" });
  yield* seedStory("ws-archived", { archivedAt: ASSIGN_AT });
  yield* seedStory("ws-dismissed-merged", { dismissedAt: ASSIGN_AT, mergedIntoStoryId: "ws-live" });
  yield* seedStory("circle-private", { audienceKind: "circle", audienceTeamId: PRIVATE_CIRCLE_ID });
  yield* seedStory("circle-solo", { audienceKind: "circle", audienceTeamId: SOLO_CIRCLE_ID });
  yield* seedStory("pair-bf", {
    audienceKind: "pair",
    audiencePairAId: PAIR_A,
    audiencePairBId: PAIR_B,
  });
  yield* seedStory("pair-ba", {
    audienceKind: "pair",
    audiencePairAId: OTHER_PAIR_A,
    audiencePairBId: OTHER_PAIR_B,
  });
  yield* seedStory("chat-private", {
    audienceKind: "agentChat",
    audienceAgentConversationId: PRIVATE_CHAT_ID,
  });
  yield* db.storySource.createMany({
    data: [
      sourceRow({ storyId: "ws-live", sourceKey: "conv:active", state: "active" }),
      sourceRow({ storyId: "ws-live", sourceKey: "conv:removed", state: "removed" }),
      sourceRow({ storyId: "ws-live", sourceKey: "conv:gone", state: "gone" }),
      sourceRow({ storyId: "ws-dismissed", sourceKey: "conv:sunk", state: "active" }),
    ],
  });
  yield* db.storyThemeProfile.create({
    data: { storyId: "ws-live", centroid: [1, 0, 0], unitCount: 1 },
  });
});

const byStoryId = Order.mapInput(Order.string, (story: CandidateStory) => story.storyId);

const summary = (stories: ReadonlyArray<CandidateStory>) =>
  Array.map(Array.sort(stories, byStoryId), (story) => ({
    storyId: story.storyId,
    state: story.state,
    audience: story.audience,
    active: Array.sort(HashSet.toValues(story.activeUnitKeys), Order.string),
    removed: Array.sort(HashSet.toValues(story.removedUnitKeys), Order.string),
    centroid: story.centroid,
  }));

const storyIdsFor = (roomKey: string) =>
  Effect.map(loadCandidateStories({ organizationId: REINTERSECT_ORG_ID, roomKey }), (stories) =>
    Array.sort(
      Array.map(stories, ({ storyId }) => storyId),
      Order.string,
    ),
  );

describe("loadCandidateStories", () => {
  it.effect(
    "loads live and dismissed workspace stories for the workspace room with their sources",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedStories;

        const stories = yield* loadCandidateStories({
          organizationId: REINTERSECT_ORG_ID,
          roomKey: STORY_UNIT_WORKSPACE_ROOM,
        });

        expect(summary(stories)).toStrictEqual([
          {
            storyId: "ws-dismissed",
            state: "dismissed",
            audience: StoryAudience.Workspace(),
            active: ["conv:sunk"],
            removed: [],
            centroid: Option.none(),
          },
          {
            storyId: "ws-live",
            state: "live",
            audience: StoryAudience.Workspace(),
            active: ["conv:active"],
            removed: ["conv:removed"],
            centroid: Option.some([1, 0, 0]),
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "adds the room's own container stories for a circle room",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedStories;

        const stories = yield* loadCandidateStories({
          organizationId: REINTERSECT_ORG_ID,
          roomKey: circleStoryGate(PRIVATE_CIRCLE_ID),
        });

        expect(
          Array.findFirst(stories, ({ storyId }) => storyId === "circle-private").pipe(
            Option.map(({ audience }) => audience),
          ),
        ).toStrictEqual(
          Option.some(StoryAudience.Gated({ gate: circleStoryGate(PRIVATE_CIRCLE_ID) })),
        );
        expect(yield* storyIdsFor(circleStoryGate(PRIVATE_CIRCLE_ID))).toStrictEqual([
          "circle-private",
          "ws-dismissed",
          "ws-live",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "adds the pair's stories and circle stories holding both people for a DM room",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedStories;

        expect(yield* storyIdsFor(pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID))).toStrictEqual([
          "circle-private",
          "pair-bf",
          "ws-dismissed",
          "ws-live",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "adds the chat's stories and circle stories holding every reader for an agent chat room",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedStories;

        expect(yield* storyIdsFor(agentChatStoryGate(PRIVATE_CHAT_ID))).toStrictEqual([
          "chat-private",
          "circle-private",
          "ws-dismissed",
          "ws-live",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
