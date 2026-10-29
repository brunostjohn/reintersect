import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { circleStoryGate, STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { DateTime, Effect, Option } from "effect";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { seedStory } from "#stories/assign/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { buildPassContext } from "#stories/write/context";
import { advancePassCursor } from "#stories/write/cursor";
import { nothingNew, passFreshness } from "#stories/write/idle";
import { StoryPass } from "#stories/write/types";

const STORY_ID = "idle-story";

const CURSOR = DateTime.unsafeMake("2026-10-20T09:00:00.000Z");

const AFTER_CURSOR = new Date("2026-10-21T09:00:00.000Z");

const seedWorld = Effect.gen(function* () {
  const memory = yield* makeStoryCollabClientMemory;

  yield* seedAccessWorld;
  yield* seedStory(STORY_ID);
  yield* memory.seed({
    storyId: STORY_ID,
    doc: storyDocJson("Launch", paragraph("p1", text("The launch is on Friday."))),
  });

  return memory;
});

const freshnessOf = (memory: Effect.Effect.Success<typeof makeStoryCollabClientMemory>) =>
  Effect.flatMap(
    Effect.provide(
      buildPassContext({
        organizationId: REINTERSECT_ORG_ID,
        storyId: STORY_ID,
        pass: StoryPass.Audience(),
      }),
      memory.layer,
    ),
    passFreshness,
  );

describe("passFreshness", () => {
  it.effect(
    "always runs a pass that has never written and skips one with nothing new since its cursor",
    () =>
      Effect.gen(function* () {
        const memory = yield* seedWorld;

        const first = yield* freshnessOf(memory);

        yield* advancePassCursor({
          storyId: STORY_ID,
          pass: StoryPass.Audience(),
          throughAt: CURSOR,
        });

        const quiet = yield* freshnessOf(memory);

        expect(first).toStrictEqual(Option.none());
        expect(quiet).toStrictEqual(
          Option.some({ evidence: 0, sources: 0, steers: 0, guidance: 0 }),
        );
        expect(Option.exists(quiet, nothingNew)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "runs again for a steer, guidance or a source change the pass can see, not a private one",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const memory = yield* seedWorld;

        yield* advancePassCursor({
          storyId: STORY_ID,
          pass: StoryPass.Audience(),
          throughAt: CURSOR,
        });
        yield* db.storySteer.createMany({
          data: [
            {
              organizationId: REINTERSECT_ORG_ID,
              storyId: STORY_ID,
              kind: "rename",
              gateKey: STORY_UNGATED_KEY,
              createdAt: AFTER_CURSOR,
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              storyId: STORY_ID,
              kind: "edit",
              gateKey: circleStoryGate(PRIVATE_CIRCLE_ID),
              createdAt: AFTER_CURSOR,
            },
          ],
        });
        yield* db.storyGuidance.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            storyId: STORY_ID,
            kind: "instruction",
            text: "Keep the launch date up top.",
            authorKind: "person",
          },
        });
        yield* db.storySource.create({
          data: {
            storyId: STORY_ID,
            organizationId: REINTERSECT_ORG_ID,
            kind: "conversation",
            sourceKey: "conv:idle-removed",
            gateKey: STORY_UNGATED_KEY,
            assignedBy: "machine",
            assignedRule: "cluster",
            state: "removed",
            stateChangedAt: AFTER_CURSOR,
            occurredAt: new Date("2026-10-01T09:00:00.000Z"),
            lastActivityAt: new Date("2026-10-01T09:00:00.000Z"),
            createdAt: new Date("2026-10-01T09:00:00.000Z"),
          },
        });

        const freshness = yield* freshnessOf(memory);

        expect(freshness).toStrictEqual(
          Option.some({ evidence: 0, sources: 1, steers: 1, guidance: 1 }),
        );
        expect(Option.exists(freshness, nothingNew)).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
