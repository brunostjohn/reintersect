import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, PrismaClientService } from "@reintersect/database";
import { Config, Effect, Layer, Redacted } from "effect";

export const LivePrismaLayer = Layer.effect(
  PrismaClientService,
  Effect.gen(function* () {
    const backendDatabase = yield* Config.redacted("DATABASE_URL");

    return yield* Effect.sync(() => {
      const adapter = new PrismaPg({
        connectionString: Redacted.value(backendDatabase),
      });
      const prisma = new PrismaClient({
        adapter,
      });

      return prisma;
    });
  }),
);
