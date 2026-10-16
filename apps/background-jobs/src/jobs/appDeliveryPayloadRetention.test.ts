import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { PruneAppDeliveryPayloads } from "#jobs/appDeliveryPayloadRetention";

describe("PruneAppDeliveryPayloads", () => {
  it.effect("clears payloads of settled deliveries older than fourteen days", () => {
    const updateMany = vi.fn(() => Effect.succeed({ count: 3 }));
    const prismaLayer = Layer.succeed(PrismaService, { appDelivery: { updateMany } } as never);

    return Effect.gen(function* () {
      yield* TestClock.setTime(new Date("2026-10-20T12:00:00.000Z").getTime());
      yield* PruneAppDeliveryPayloads.run({}, Option.none());

      expect(updateMany).toHaveBeenCalledExactlyOnceWith({
        where: {
          status: { in: ["Delivered", "Failed", "Dead"] },
          createdAt: { lt: new Date("2026-10-06T12:00:00.000Z") },
          payload: { not: Prisma.DbNull },
        },
        data: { payload: Prisma.DbNull },
      });
    }).pipe(Effect.provide(prismaLayer));
  });
});
