import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  PrismaService,
} from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { Clock, Effect, Exit } from "effect";
import { BRUNO_CTX, createServerTestLayer, MockConfigProvider } from "#__test__/index";
import { storyCreateServerMutators } from "#mutations/server/stories/create";
import { runStoryMutation, storyEvents, storyJobs } from "#mutations/server/stories/testFixtures";

const WRITE_JOB = "write-story";

describe("[zero.server] stories.create", () => {
  it.live(
    "regates the first source, asks for an urgent write and captures a person-made story",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const storyId = createId();
        const sourceId = createId();
        const createdAt = yield* Clock.currentTimeMillis;

        expect(
          yield* runStoryMutation(
            storyCreateServerMutators.create.effect({
              args: {
                storyId,
                createdAt,
                audience: { _tag: "workspace" },
                from: {
                  id: sourceId,
                  kind: "conversation",
                  targetId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
                },
              },
              ctx: BRUNO_CTX,
            }),
          ),
        ).toStrictEqual(Exit.void);
        expect(yield* db.storySource.findUniqueOrThrow({ where: { id: sourceId } })).toMatchObject({
          gateKind: "circle",
          gateKey: circleStoryGate(ALL_HANDS_TEAM_ID),
        });
        expect(yield* storyJobs(WRITE_JOB)).toMatchObject([
          { payload: { storyId, reason: "window", urgency: "urgent" } },
        ]);
        expect(yield* storyEvents("story_created")).toMatchObject([
          {
            story_id: storyId,
            audience_kind: "workspace",
            created_by: "person",
            source_count: 1,
            unit_kinds: ["conversation"],
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "captures an empty story without asking for a write",
    Effect.fn(
      function* () {
        const storyId = createId();
        const createdAt = yield* Clock.currentTimeMillis;

        expect(
          yield* runStoryMutation(
            storyCreateServerMutators.create.effect({
              args: { storyId, createdAt, audience: { _tag: "workspace" }, from: null },
              ctx: BRUNO_CTX,
            }),
          ),
        ).toStrictEqual(Exit.void);
        expect(yield* storyJobs(WRITE_JOB)).toStrictEqual([]);
        expect(yield* storyEvents("story_created")).toMatchObject([
          { story_id: storyId, created_by: "person", source_count: 0, unit_kinds: [] },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});
