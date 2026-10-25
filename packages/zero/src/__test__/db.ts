import type { AnalyticsService, PosthogService } from "@reintersect/effect/services";
import type { PosthogTest } from "@reintersect/effect/test/posthog";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { PrismaClient, PrismaClientService, PrismaService } from "@reintersect/database";
import { DB_OBJECT_GROUPS, renderAll } from "@reintersect/database/dbObjects";
import { drizzlePglite } from "@reintersect/database/drizzle/pglite";
import { schema } from "@reintersect/database/zero";
import { AnalyticsTestLayer } from "@reintersect/effect/test/analytics";
import { makeServerZeroDatabase, ServerZero, ServerZeroDatabase } from "@reintersect/zero/server";
import { Context, Effect, Layer } from "effect";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { inject, vi } from "vitest";
import { getSchemaSql } from "./dbSetupHelpers";
import "./vitest-extend";
import { TransactionalTestPGlite } from "./pgliteTestTransactions";
import { type ZQLDatabase, zeroPglite } from "./pgliteZero";

export const setupPglite = (): {
  pglite: PGlite;
  adapter: PrismaPGlite;
  prisma: PrismaClient;
} => {
  const pglite = new PGlite({ extensions: { vector } });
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

const createSharedPglite = (seed: boolean) =>
  Effect.gen(function* () {
    const pglite = seed
      ? new TransactionalTestPGlite({
          loadDataDir: new Blob([inject("pgliteSnapshot")]),
          extensions: { vector },
        })
      : new TransactionalTestPGlite({ extensions: { vector } });

    yield* Effect.if(seed, {
      onTrue: () => Effect.promise(() => pglite.waitReady),
      onFalse: () =>
        Effect.promise(() => pglite.exec(`${getSchemaSql()}\n\n${renderAll(DB_OBJECT_GROUPS)}`)),
    });

    return pglite;
  });

const sharedPglite = {
  seeded: Effect.runSync(Effect.cached(createSharedPglite(true))),
  unseeded: Effect.runSync(Effect.cached(createSharedPglite(false))),
};

const restoreInstanceSpies = (instance: object) => {
  for (const name of Object.getOwnPropertyNames(instance)) {
    const value = Reflect.get(instance, name);
    if (vi.isMockFunction(value)) value.mockRestore();
  }
};

export const createTestPgliteLayer = (seed: boolean) =>
  Layer.scoped(
    PgliteTestService,
    Effect.gen(function* () {
      const pglite = yield* seed ? sharedPglite.seeded : sharedPglite.unseeded;
      const release = yield* Effect.promise(() => pglite.beginTestTransaction());
      const lease = { active: true };
      const scopedPglite = new Proxy(pglite, {
        get(target, property) {
          const value = Reflect.get(target, property, target);
          if (typeof value !== "function") return value;
          return (...args: unknown[]) => {
            if (!lease.active) throw new Error("The PGlite test fixture has been released");
            return Reflect.apply(value, target, args);
          };
        },
      });

      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          lease.active = false;
          restoreInstanceSpies(pglite);
        }).pipe(Effect.andThen(Effect.promise(release))),
      );
      return { pglite: scopedPglite };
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

    return {
      db: zeroPglite(
        { ...schema, enableLegacyQueries: false, enableLegacyMutators: false },
        pglite.pglite,
      ),
    };
  }),
);

export const createDbProvider = (pglite: PGlite) =>
  zeroPglite({ ...schema, enableLegacyQueries: false, enableLegacyMutators: false }, pglite);

const ServerZeroDatabaseTestLayer = Layer.effect(
  ServerZeroDatabase,
  Effect.gen(function* () {
    const { pglite } = yield* PgliteTestService;

    return makeServerZeroDatabase(drizzlePglite({ client: pglite }));
  }),
);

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
  const serverZeroLayer = ServerZero.Default.pipe(
    Layer.provide(ServerZeroDatabaseTestLayer),
    Layer.provide(pgliteLayer),
  );
  const prismaQueryLayer = Layer.provide(PrismaService.Default, prismaLayer);

  return Layer.mergeAll(
    pgliteLayer,
    prismaLayer,
    pgliteTestLayer,
    serverZeroLayer,
    prismaQueryLayer,
    analyticsTestLayer,
  );
};
