import { Effect, Layer } from "effect";
import { Resource } from "@/resource";
import { PrismaClient, PrismaClientService } from "@reintersect/database";
import { Redacted } from "effect";
import { PrismaPg } from "@prisma/adapter-pg";

export const LivePrismaLayer = Layer.effect(
  PrismaClientService,
  Effect.gen(function* () {
    const resource = yield* Resource;
    const backendDatabase = yield* resource.get("BackendDatabase");

    return yield* Effect.sync(() => {
      const adapter = new PrismaPg({
        connectionString: `postgres://${Redacted.value(backendDatabase).username}:${Redacted.value(backendDatabase).password}@${Redacted.value(backendDatabase).host}:${Redacted.value(backendDatabase).port}/${Redacted.value(backendDatabase).database}`,
      });
      const prisma = new PrismaClient({
        adapter,
      });

      return prisma;
    });
  })
);
