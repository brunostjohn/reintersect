import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { circleStoryGate, conversationSourceKey } from "@reintersect/effect/schema";
import { createAllDbsLayer, seedPost } from "@reintersect/zero/test";
import { Effect, HashMap, Option } from "effect";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { loadStoryListFacts, loadStoryReadFacts } from "#stories/write/readStories";

const AT = new Date("2026-10-20T09:00:00.000Z");

interface SourceOptions {
  readonly storyId: string;
  readonly postId: string;
  readonly state: "active" | "removed";
}

const source = ({ storyId, postId, state }: SourceOptions) => ({
  storyId,
  organizationId: REINTERSECT_ORG_ID,
  kind: "conversation" as const,
  sourceKey: conversationSourceKey(postId),
  postId,
  assignedBy: "person" as const,
  assignedRule: "person" as const,
  state,
  occurredAt: AT,
  lastActivityAt: AT,
});

describe("story read facts", () => {
  it.effect(
    "reads each story's audience gate, its live sources and which story is being written",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;

        const postId = yield* seedPost({ teamId: PRIVATE_CIRCLE_ID });

        yield* db.story.createMany({
          data: [
            {
              id: "story_workspace",
              organizationId: REINTERSECT_ORG_ID,
              audienceKind: "workspace",
              createdByKind: "agent",
              title: "Workspace story",
            },
            {
              id: "story_circle",
              organizationId: REINTERSECT_ORG_ID,
              audienceKind: "circle",
              audienceTeamId: PRIVATE_CIRCLE_ID,
              createdByKind: "agent",
              title: "Circle story",
            },
          ],
        });
        yield* db.storySource.createMany({
          data: [
            source({ storyId: "story_workspace", postId, state: "active" }),
            source({ storyId: "story_circle", postId, state: "removed" }),
          ],
        });

        const listed = yield* loadStoryListFacts({
          organizationId: REINTERSECT_ORG_ID,
          writingStoryId: "story_circle",
          read: {
            input: {},
            output: {
              stories: [
                { storyId: "story_workspace" },
                { storyId: "story_circle" },
                { storyId: "story_missing" },
              ],
            },
          },
        });
        const opened = yield* loadStoryReadFacts({
          organizationId: REINTERSECT_ORG_ID,
          writingStoryId: "story_circle",
          read: { input: { storyId: "story_workspace" }, output: {} },
        });
        const elsewhere = yield* loadStoryListFacts({
          organizationId: "another-organization",
          writingStoryId: "story_circle",
          read: { input: {}, output: { stories: [{ storyId: "story_workspace" }] } },
        });

        expect(HashMap.get(listed.stories, "story_workspace")).toStrictEqual(
          Option.some({ gate: null, writing: false, postIds: [postId], decisionIds: [] }),
        );
        expect(HashMap.get(listed.stories, "story_circle")).toStrictEqual(
          Option.some({
            gate: circleStoryGate(PRIVATE_CIRCLE_ID),
            writing: true,
            postIds: [],
            decisionIds: [],
          }),
        );
        expect(HashMap.has(listed.stories, "story_missing")).toBe(false);
        expect(HashMap.keys(opened.stories).next().value).toBe("story_workspace");
        expect(HashMap.size(opened.stories)).toBe(1);
        expect(HashMap.size(elsewhere.stories)).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
