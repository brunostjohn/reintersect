import type { StoryParityCase } from "@reintersect/database/storyAccessParity";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  STORY_PARITY_CASES,
  STORY_PARITY_SESSIONS,
  seedStoryParityWorld,
} from "@reintersect/database/storyAccessParity";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, HashSet, Option } from "effect";
import { audienceOf } from "#stories/assign/candidates";
import { readersOfAudience } from "./readers.ts";
import { ACCESS_TEST_TIMEOUT } from "./testFixtures.ts";
import { Readers } from "./types.ts";

const readsAudience = Effect.fn("test.readsAudience")(function* ({
  story,
  reader,
}: StoryParityCase) {
  const db = yield* PrismaService;

  const { memberId } = STORY_PARITY_SESSIONS[reader];
  const { organizationId } = story.row;
  const readers = yield* Effect.transposeMapOption(audienceOf(story.row), (audience) =>
    readersOfAudience({ organizationId, audience }),
  );

  return yield* Option.match(readers, {
    onNone: () => Effect.succeed(false),
    onSome: Readers.$match({
      Members: ({ memberIds }) => Effect.succeed(HashSet.has(memberIds, memberId)),
      AllActiveMembers: () =>
        Effect.map(
          db.member.count({ where: { id: memberId, organizationId, deactivated: false } }),
          (count) => count > 0,
        ),
    }),
  });
});

describe("story audience parity", () => {
  it.effect(
    "puts a reader among the readers of a story's audience exactly when the matrix lists them",
    () =>
      Effect.gen(function* () {
        yield* seedStoryParityWorld;

        yield* Effect.forEach(STORY_PARITY_CASES, (parityCase) =>
          Effect.map(readsAudience(parityCase), (reads) =>
            expect({ name: parityCase.name, reads }).toEqual({
              name: parityCase.name,
              reads: parityCase.expected.rule,
            }),
          ),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
