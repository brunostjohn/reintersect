import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { circleStoryGate, conversationSourceKey } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Number } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { refreshStoryActivityDays } from "#stories/activity/refresh";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import { runRegate } from "./run.ts";
import { makeCirclePrivate, seedRegateStory } from "./testFixtures.ts";

const RegateActivityTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
);

const STORY_ID = "story-regate-activity";

const CIRCLE_GATE = circleStoryGate(PUBLIC_CIRCLE_ID);

const activityGates = Effect.flatMap(PrismaService, (db) =>
  db.storyActivityDay.findMany({
    where: { storyId: STORY_ID },
    select: { gateKind: true, gateKey: true, gateTeamId: true, count: true },
  }),
);

describe("runRegate activity days", () => {
  it.effect(
    "moves a narrowed source's activity counts under its new gate",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const memory = yield* makeStoryCollabClientMemory;

        yield* seedAccessWorld;

        const postId = yield* seedConversation(PUBLIC_CIRCLE_ID);

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: `${postId}-reply`,
            postId,
            authorId: FABIA_MEMBER_ID,
            content: textDocument("Ship it."),
          },
        });
        yield* seedRegateStory({
          storyId: STORY_ID,
          sources: [
            {
              kind: "conversation",
              sourceKey: conversationSourceKey(postId),
              entityId: postId,
              gate: null,
            },
          ],
          citations: [],
        });
        yield* refreshStoryActivityDays(STORY_ID);

        const before = yield* activityGates;

        yield* makeCirclePrivate(PUBLIC_CIRCLE_ID);
        yield* runRegate({
          organizationId: REINTERSECT_ORG_ID,
          scope: { _tag: "circle", teamId: PUBLIC_CIRCLE_ID },
          requestKey: "regate-activity-1",
        }).pipe(Effect.provide(memory.layer));

        const after = yield* activityGates;

        expect(Array.dedupe(Array.map(before, ({ gateKey }) => gateKey))).toStrictEqual(["story"]);
        expect(
          Array.map(after, ({ gateKind, gateKey, gateTeamId }) => ({
            gateKind,
            gateKey,
            gateTeamId,
          })),
        ).toStrictEqual(
          Array.map(after, () => ({
            gateKind: "circle",
            gateKey: CIRCLE_GATE,
            gateTeamId: PUBLIC_CIRCLE_ID,
          })),
        );
        expect(Number.sumAll(Array.map(after, ({ count }) => count))).toBe(2);
        expect(Number.sumAll(Array.map(before, ({ count }) => count))).toBe(2);
      }).pipe(Effect.provide(RegateActivityTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
