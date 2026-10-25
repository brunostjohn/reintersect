import { describe, expect, it } from "@effect/vitest";
import { PrismaService, STAGED_MESSAGE_SWEEP_AGE } from "@reintersect/database";
import { Duration, Effect, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { DropAbandonedStagedMessages } from "./dropAbandonedStagedMessages.ts";

const NOW = new Date("2026-10-24T12:00:00.000Z");

const SWEEP_AGE_MS = Duration.toMillis(STAGED_MESSAGE_SWEEP_AGE);

const ABANDONED = {
  where: {
    uploadStaged: true,
    createdAt: { lt: new Date(NOW.getTime() - SWEEP_AGE_MS) },
  },
};

const prismaFixture = () => {
  const deleteComments = vi.fn(() => Effect.succeed({ count: 2 }));
  const deleteDirectMessages = vi.fn(() => Effect.succeed({ count: 1 }));
  const layer = Layer.succeed(PrismaService, {
    teamMessageBoardPostComment: { deleteMany: deleteComments },
    memberChatMessage: { deleteMany: deleteDirectMessages },
  } as never);

  return { deleteComments, deleteDirectMessages, layer };
};

describe("DropAbandonedStagedMessages", () => {
  it("sweeps at the age the dashboard expires staged messages on the device", () => {
    expect(Duration.toHours(STAGED_MESSAGE_SWEEP_AGE)).toBe(24);
  });

  it.effect("deletes staged comments and direct messages created more than a day ago", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());
      yield* DropAbandonedStagedMessages.run({}, Option.none());

      expect(fixture.deleteComments).toHaveBeenCalledExactlyOnceWith(ABANDONED);
      expect(fixture.deleteDirectMessages).toHaveBeenCalledExactlyOnceWith(ABANDONED);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("moves the cutoff with the clock so a younger staged message survives", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime() + 30 * 60 * 1000);
      yield* DropAbandonedStagedMessages.run({}, Option.none());

      expect(fixture.deleteComments).toHaveBeenCalledExactlyOnceWith({
        where: {
          uploadStaged: true,
          createdAt: { lt: new Date(NOW.getTime() + 30 * 60 * 1000 - SWEEP_AGE_MS) },
        },
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("fails when a delete fails so BullMQ retries the sweep", () => {
    const layer = Layer.succeed(PrismaService, {
      teamMessageBoardPostComment: { deleteMany: () => Effect.die("unreachable database") },
      memberChatMessage: { deleteMany: () => Effect.succeed({ count: 0 }) },
    } as never);

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());
      const exit = yield* Effect.exit(DropAbandonedStagedMessages.run({}, Option.none()));

      expect(exit._tag).toBe("Failure");
    }).pipe(Effect.provide(layer));
  });
});
