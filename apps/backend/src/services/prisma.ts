import { BunPostgresAdapter } from "@abcx3/prisma-bun-adapter";
import { PrismaClient, PrismaClientService } from "@reintersect/database";
import { Config, Effect, Layer, Redacted } from "effect";

export const LivePrismaLayer = Layer.effect(
  PrismaClientService,
  Effect.gen(function* () {
    const backendDatabase = yield* Config.redacted("DATABASE_URL");

    return yield* Effect.sync(() => {
      const adapter = new BunPostgresAdapter({
        connectionString: Redacted.value(backendDatabase),
        maxConnections: 20,
      });
      const prisma = new PrismaClient({
        adapter,
      });

      return prisma;
    });
  }),
);
