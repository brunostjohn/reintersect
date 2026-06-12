import type { AnalyticsService, PosthogService } from "@reintersect/effect/services";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { PrismaClient, PrismaClientService, PrismaService } from "@reintersect/database";
import { schema } from "@reintersect/database/zero";
import { AnalyticsTestLayer, type PosthogTest } from "@reintersect/effect/test";
import { Context, Effect, Layer } from "effect";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { inject } from "vitest";
import { getSchemaSql } from "./dbSetupHelpers";
import "./vitest-extend";
import { type ZQLDatabase, zeroPglite } from "./pgliteZero";

export const setupPglite = (): {
  pglite: PGlite;
  adapter: PrismaPGlite;
  prisma: PrismaClient;
} => {
  const pglite = new PGlite();
  const adapter = new PrismaPGlite(pglite);
  const prisma = new PrismaClient({
    // @ts-expect-error - this works but its weird so needs to be fixed eventually
    adapter,
  });

  return { pglite, adapter, prisma };
};

type TestPrismaClient = ReturnType<typeof setupPglite>["prisma"];

export const createTestPrismaLayer = (prisma: TestPrismaClient) =>
  Layer.effect(PrismaClientService, Effect.succeed(prisma));

export class PgliteTestService extends Context.Tag("PgliteTestService")<
  PgliteTestService,
  {
    pglite: PGlite;
  }
>() {}

export const createTestPgliteLayer = (seed: boolean) =>
  Layer.scoped(
    PgliteTestService,
    Effect.gen(function* () {
      let pglite: PGlite;

      if (seed) {
        const snapshot = inject("pgliteSnapshot");
        pglite = new PGlite({ loadDataDir: new Blob([snapshot]) });
        yield* Effect.promise(() => pglite.waitReady);
      } else {
        pglite = new PGlite();
        yield* Effect.tryPromise({
          try: async () => {
            await pglite.exec(getSchemaSql());
          },
          catch: (error) => {
            console.error(error);
            throw error;
          },
        });
      }

      yield* Effect.addFinalizer(() => Effect.promise(async () => await pglite.close()));
      return { pglite };
    }),
  );

export const createTestPrismaLayerUsingPglite = () =>
  Layer.effect(
    PrismaClientService,
    Effect.gen(function* () {
      const pglite = yield* PgliteTestService;
      const adapter = new PrismaPGlite(pglite.pglite);
      const prisma = new PrismaClient({
        // @ts-expect-error - this works but its weird so needs to be fixed eventually
        adapter,
      });

      return prisma;
    }),
  );

export {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_TEAM_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
  seed,
  testPostId,
} from "@reintersect/database";

export class ZeroPgLiteTestService extends Context.Tag("ZeroPgLiteTestService")<
  ZeroPgLiteTestService,
  {
    db: ZQLDatabase<typeof schema, Transaction>;
  }
>() {}

export const ZeroPgLiteTestLayer = Layer.effect(
  ZeroPgLiteTestService,
  Effect.gen(function* () {
    const pglite = yield* PgliteTestService;
    const db = zeroPglite(
      { ...schema, enableLegacyQueries: false, enableLegacyMutators: false },
      pglite.pglite,
    );
    return { db };
  }),
);

export const createDbProvider = (pglite: PGlite) =>
  zeroPglite({ ...schema, enableLegacyQueries: false, enableLegacyMutators: false }, pglite);

interface CreateAllDbsLayerProps {
  seed: boolean;
}

/**
 * Pinned to importable service names so consumers' declaration emit doesn't
 * reference unexported types from `@reintersect/effect`'s built output.
 */
const analyticsTestLayer: Layer.Layer<AnalyticsService | PosthogService | PosthogTest> =
  AnalyticsTestLayer;

export const createAllDbsLayer = ({ seed }: CreateAllDbsLayerProps) => {
  const pgliteLayer = createTestPgliteLayer(seed);
  const prismaLayer = createTestPrismaLayerUsingPglite().pipe(Layer.provideMerge(pgliteLayer));
  const pgliteTestLayer = ZeroPgLiteTestLayer.pipe(Layer.provideMerge(pgliteLayer));
  const prismaQueryLayer = Layer.provide(PrismaService.Default, prismaLayer);

  return Layer.mergeAll(
    pgliteLayer,
    prismaLayer,
    pgliteTestLayer,
    prismaQueryLayer,
    analyticsTestLayer,
  );
};
