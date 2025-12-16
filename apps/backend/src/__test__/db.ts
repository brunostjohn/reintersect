import { PGlite, Transaction } from "@electric-sql/pglite";
import { PrismaClient, PrismaService } from "@reintersect/database";
import { PrismaClientService } from "@reintersect/database";
import { Context, Effect, Layer } from "effect";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { zeroPglite, ZQLDatabase } from "./pgliteZero";
import { schema } from "@/zero";
import { getSchemaSql } from "./dbSetupHelpers";
import { seed as seedPrisma } from "@reintersect/database";

export const setupPglite = () => {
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
  Layer.effect(
    PrismaClientService,
    Effect.succeed({
      tx: prisma,
      client: prisma,
    })
  );

//   export const PrismaLayer = Layer.provide(
//     PrismaService.Default,
//     Layer.succeed(PrismaClientService, prisma),
//   )

export class PgliteTestService extends Context.Tag("PgliteTestService")<
  PgliteTestService,
  {
    pglite: PGlite;
  }
>() {}

export const createTestPgliteLayer = (pglite: PGlite) =>
  Layer.scoped(
    PgliteTestService,
    Effect.gen(function* () {
      yield* Effect.addFinalizer(() => Effect.promise(async () => await pglite.close()));

      yield* Effect.tryPromise({
        try: async () => {
          const sql = getSchemaSql();
          await pglite.exec(sql);
        },
        catch: (error) => {
          console.error(error);
          throw error;
        },
      });
      return { pglite };
    })
  );

export const createTestPrismaLayerUsingPglite = (seed: boolean) =>
  Layer.effect(
    PrismaClientService,
    Effect.gen(function* () {
      const pglite = yield* PgliteTestService;
      const adapter = new PrismaPGlite(pglite.pglite);
      const prisma = new PrismaClient({
        // @ts-expect-error - this works but its weird so needs to be fixed eventually
        adapter,
      });

      if (seed) {
        yield* Effect.tryPromise({
          try: async () => await seedPrisma(prisma),
          catch: (error) => {
            console.error(error);
            throw error;
          },
        });
      }

      return { tx: prisma, client: prisma };
    })
  );

export {
  seed,
  BRUNO_USER_ID,
  FABIA_USER_ID,
  AUSTIN_USER_ID,
  REINTERSECT_ORG_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_TEAM_ID,
  AUSTIN_TEAM_ID,
  FRENS_TEAM_ID,
  BRUNO_AND_FABIA_TEAM_ID,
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
    const db = zeroPglite(schema, pglite.pglite);
    return { db };
  })
);

export const createDbProvider = (pglite: PGlite) => zeroPglite(schema, pglite);

export const createAllDbsLayer = ({ seed }: { seed: boolean }) => {
  const pgliteLayer = createTestPgliteLayer(new PGlite());
  const prismaLayer = createTestPrismaLayerUsingPglite(seed).pipe(Layer.provideMerge(pgliteLayer));
  const pgliteTestLayer = ZeroPgLiteTestLayer.pipe(Layer.provideMerge(pgliteLayer));
  const prismaQueryLayer = Layer.provide(PrismaService.Default, prismaLayer);

  return Layer.mergeAll(pgliteLayer, prismaLayer, pgliteTestLayer, prismaQueryLayer);
};
