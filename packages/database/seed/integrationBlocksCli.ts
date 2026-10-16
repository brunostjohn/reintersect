import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClientService, PrismaService } from "@reintersect/database/effect";
import { materializePostEvents, materializeTeamFeedEvents } from "@reintersect/database/events";
import { PrismaClient } from "@reintersect/database/generatedClient";
import { Config, Console, Effect, Layer, Schema } from "effect";
import { seedIntegrationBlocksPlayground } from "./integrationBlocks";

class BlocksSeedEnvironmentError extends Schema.TaggedError<BlocksSeedEnvironmentError>()(
  "BlocksSeedEnvironmentError",
  { message: Schema.String },
) {}

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
const POSTGRES_PROTOCOLS = ["postgres:", "postgresql:"];

const client = Layer.scoped(
  PrismaClientService,
  Effect.gen(function* () {
    const databaseUrl = yield* Config.string("DATABASE_URL");
    const stackDatabaseUrl = yield* Config.string("STACK_DATABASE_URL");

    const endpoint = yield* Effect.try({
      try: () => new URL(databaseUrl),
      catch: () =>
        new BlocksSeedEnvironmentError({
          message: "The app blocks playground requires a local stack database URL",
        }),
    });
    if (
      databaseUrl !== stackDatabaseUrl ||
      !LOCAL_HOSTS.includes(endpoint.hostname) ||
      !POSTGRES_PROTOCOLS.includes(endpoint.protocol)
    ) {
      return yield* new BlocksSeedEnvironmentError({
        message:
          "Run this additive seed through pnpm stack exec against the worktree's local database",
      });
    }

    return yield* Effect.acquireRelease(
      Effect.sync(
        () => new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) }),
      ),
      (db) => Effect.promise(() => db.$disconnect()),
    );
  }),
);

await Effect.gen(function* () {
  const db = yield* PrismaClientService;

  const result = yield* seedIntegrationBlocksPlayground;
  yield* Effect.forEach(
    result.posts,
    ({ id }) => Effect.promise(() => materializePostEvents(db, id)),
    { discard: true },
  );
  yield* Effect.promise(() => materializeTeamFeedEvents(db, result.teamId));
  yield* Console.log(JSON.stringify(result, null, 2));
}).pipe(Effect.provide(PrismaService.Default.pipe(Layer.provideMerge(client))), Effect.runPromise);
