import { Reactivity } from "@effect/experimental";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, PrismaClientService, PrismaService, seed } from "@reintersect/database";
import { PgDrizzle, relations, type schema } from "@reintersect/database/drizzle";
import { Drizzle, DrizzleClientLive } from "@reintersect/effect/services";
import { getSchemaSql } from "@reintersect/zero/test";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { ConfigProvider, Context, Effect, Layer } from "effect";
import { Client } from "pg";

const POSTGRES_IMAGE = "pgvector/pgvector:pg17";

export class PostgresTestDatabase extends Context.Tag("@reintersect/backend/PostgresTestDatabase")<
  PostgresTestDatabase,
  { readonly url: string }
>() {}

const applySchema = (url: string) =>
  Effect.promise(async () => {
    const client = new Client({ connectionString: url });

    await client.connect();
    await client.query(getSchemaSql());
    await client.end();
  });

const PostgresContainerLayer = Layer.scoped(
  PostgresTestDatabase,
  Effect.gen(function* () {
    const container = yield* Effect.acquireRelease(
      Effect.promise(() => new PostgreSqlContainer(POSTGRES_IMAGE).start()),
      (started) => Effect.promise(() => started.stop()),
    );
    const url = container.getConnectionUri();

    yield* applySchema(url);

    return { url };
  }),
);

const PrismaClientOnPostgres = Layer.scoped(
  PrismaClientService,
  Effect.gen(function* () {
    const { url } = yield* PostgresTestDatabase;

    const prisma = yield* Effect.acquireRelease(
      Effect.sync(() => new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })),
      (client) => Effect.promise(() => client.$disconnect()),
    );

    yield* Effect.promise(() => seed(prisma));

    return prisma;
  }),
);

const makeDrizzle = PgDrizzle.makeWithDefaults<typeof schema, typeof relations>({ relations });

const DrizzleOnPostgres = Layer.unwrapEffect(
  Effect.map(PostgresTestDatabase, ({ url }) =>
    Layer.effect(Drizzle, makeDrizzle).pipe(
      Layer.provide(DrizzleClientLive),
      Layer.provide(Reactivity.layer),
      Layer.provide(Layer.scope),
      Layer.provide(
        Layer.setConfigProvider(ConfigProvider.fromMap(new Map([["DATABASE_URL", url]]))),
      ),
    ),
  ),
);

export const PostgresTestLayer = Layer.mergeAll(
  PrismaService.Default.pipe(Layer.provideMerge(PrismaClientOnPostgres)),
  DrizzleOnPostgres,
).pipe(Layer.provideMerge(PostgresContainerLayer));
