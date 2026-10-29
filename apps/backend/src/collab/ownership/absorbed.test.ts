import { describe, expect, it } from "@effect/vitest";
import {
  PrismaConnectionError,
  PrismaService,
  PrismaUniqueConstraintError,
} from "@reintersect/database";
import { Cause, Effect, Exit, Layer } from "effect";
import { StoryOwnerUnavailableError } from "#collab/types";
import { restoreAbsorbed, storyAbsorbedInto } from "./absorbed";

const STORY_ID = "story-source";

const failure = { cause: {} as never, operation: "updateMany", model: "StoryDoc" };

const withStoryDoc = (storyDoc: Record<string, unknown>) =>
  Effect.provide(Layer.succeed(PrismaService, { storyDoc } as never));

const unreachable = new StoryOwnerUnavailableError({ storyId: STORY_ID, reason: "unreachable" });

describe("absorbed story rows", () => {
  it.effect("retries a restore only when the store couldn't be reached", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        restoreAbsorbed({ storyId: STORY_ID, intoStoryId: "story-target" }),
      ).pipe(withStoryDoc({ updateMany: () => Effect.fail(new PrismaConnectionError(failure)) }));

      expect(exit).toEqual(Exit.fail(unreachable));
    }),
  );

  it.effect("treats a constraint failure on restore as a defect, not as unavailable", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        restoreAbsorbed({ storyId: STORY_ID, intoStoryId: "story-target" }),
      ).pipe(
        withStoryDoc({ updateMany: () => Effect.fail(new PrismaUniqueConstraintError(failure)) }),
      );

      expect(Exit.isFailure(exit) && Cause.isDie(exit.cause)).toBe(true);
      expect(Exit.isFailure(exit) && Cause.isFailure(exit.cause)).toBe(false);
    }),
  );

  it.effect("reads a missing story doc as not absorbed and an unreachable one as unavailable", () =>
    Effect.gen(function* () {
      const missing = yield* storyAbsorbedInto(STORY_ID).pipe(
        withStoryDoc({ findUnique: () => Effect.succeed(null) }),
      );
      const down = yield* Effect.exit(storyAbsorbedInto(STORY_ID)).pipe(
        withStoryDoc({
          findUnique: () =>
            Effect.fail(new PrismaConnectionError({ ...failure, operation: "findUnique" })),
        }),
      );

      expect(missing._tag).toBe("None");
      expect(down).toEqual(Exit.fail(unreachable));
    }),
  );
});
