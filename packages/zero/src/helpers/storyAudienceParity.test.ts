import { describe, expect, it } from "@effect/vitest";
import {
  STORY_PARITY_CASES,
  STORY_PARITY_SESSIONS,
  seedStoryParityWorld,
} from "@reintersect/database/storyAccessParity";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { builder } from "#builder";
import { readableNarrowedStory, readableStory } from "#helpers/index";

describe("story audience parity", () => {
  it.effect(
    "opens a story through readableStory and readableNarrowedStory for exactly the readers the matrix lists",
    () =>
      Effect.gen(function* () {
        yield* seedStoryParityWorld;

        yield* Effect.forEach(STORY_PARITY_CASES, ({ name, story, reader, expected }) =>
          Effect.gen(function* () {
            const ctx = STORY_PARITY_SESSIONS[reader];
            const byId = builder.story.where("id", "=", story.row.id);

            const planned = yield* runZQL(readableStory(ctx)(byId).one());
            const narrowed = yield* runZQL(readableNarrowedStory(ctx)(byId).one());

            expect({
              name,
              planned: planned !== undefined,
              narrowed: narrowed !== undefined,
            }).toEqual({ name, planned: expected.zero, narrowed: expected.zero });
          }),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
