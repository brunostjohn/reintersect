import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { DeleteExpiredNotifications } from "#jobs/deleteExpiredNotifications";

describe("DeleteExpiredNotifications", () => {
  it.effect("deletes notifications created at least three months ago regardless of state", () => {
    const deleteMany = vi.fn(() => Effect.succeed({ count: 4 }));
    const prismaLayer = Layer.succeed(PrismaService, {
      notification: { deleteMany },
    } as never);

    return Effect.gen(function* () {
      yield* TestClock.setTime(new Date("2026-08-06T12:00:00.000Z").getTime());
      yield* DeleteExpiredNotifications.run({}, Option.none());

      expect(deleteMany).toHaveBeenCalledExactlyOnceWith({
        where: {
          createdAt: { lte: new Date("2026-05-06T12:00:00.000Z") },
        },
      });
    }).pipe(Effect.provide(prismaLayer));
  });
});
