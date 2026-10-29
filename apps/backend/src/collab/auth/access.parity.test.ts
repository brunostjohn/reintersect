import type { StoryReaderFacts } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { loadStoryReaderFacts, PrismaService, storyAccessibleWhere } from "@reintersect/database";
import {
  STORY_PARITY_CASES,
  STORY_PARITY_FACTS,
  STORY_PARITY_GATES,
  STORY_PARITY_READERS,
  STORY_PARITY_SESSIONS,
  seedStoryParityWorld,
} from "@reintersect/database/storyAccessParity";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Order } from "effect";
import { StoryAccess } from "#collab/auth/access";

const TEST_LAYER = StoryAccess.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const PARITY_TIMEOUT = { timeout: 60_000 };

const factsView = (facts: StoryReaderFacts) => ({
  ...facts,
  readableTeamIds: Array.sort(facts.readableTeamIds, Order.string),
  readableAgentChatIds: Array.sort(facts.readableAgentChatIds, Order.string),
});

describe("story audience parity", () => {
  it.effect(
    "loads the declared reader facts for every reader",
    () =>
      Effect.gen(function* () {
        yield* seedStoryParityWorld;

        yield* Effect.forEach(STORY_PARITY_READERS, (reader) =>
          Effect.map(
            loadStoryReaderFacts({
              session: STORY_PARITY_SESSIONS[reader],
              gates: STORY_PARITY_GATES,
            }),
            (facts) =>
              expect({ reader, facts: factsView(facts) }).toEqual({
                reader,
                facts: factsView(STORY_PARITY_FACTS[reader]),
              }),
          ),
        );
      }).pipe(Effect.provide(TEST_LAYER)),
    PARITY_TIMEOUT,
  );

  it.effect(
    "opens a story through StoryAccess for exactly the readers the matrix lists",
    () =>
      Effect.gen(function* () {
        const access = yield* StoryAccess;

        yield* seedStoryParityWorld;

        yield* Effect.forEach(STORY_PARITY_CASES, ({ name, story, reader, expected }) =>
          access.canOpen({ session: STORY_PARITY_SESSIONS[reader], storyId: story.row.id }).pipe(
            Effect.as(true),
            Effect.catchTag("StoryNotFoundError", () => Effect.succeed(false)),
            Effect.map((opened) =>
              expect({ name, opened }).toEqual({ name, opened: expected.rule }),
            ),
          ),
        );
      }).pipe(Effect.provide(TEST_LAYER)),
    PARITY_TIMEOUT,
  );

  it.effect(
    "matches a story with storyAccessibleWhere for exactly the readers the matrix lists",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedStoryParityWorld;

        yield* Effect.forEach(STORY_PARITY_CASES, ({ name, story, reader, expected }) =>
          Effect.map(
            db.story.count({
              where: {
                AND: [{ id: story.row.id }, storyAccessibleWhere(STORY_PARITY_SESSIONS[reader])],
              },
            }),
            (count) => expect({ name, opened: count > 0 }).toEqual({ name, opened: expected.rule }),
          ),
        );
      }).pipe(Effect.provide(TEST_LAYER)),
    PARITY_TIMEOUT,
  );
});
