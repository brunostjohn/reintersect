import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClientService, PrismaService } from "@reintersect/database/effect";
import { materializePostEvents, materializeTeamFeedEvents } from "@reintersect/database/events";
import { PrismaClient } from "@reintersect/database/generatedClient";
import { Config, Console, Effect, Layer, Schema } from "effect";
import { writeSeedConversationSurfaces } from "./circleChat";
import { seedPollPlayground } from "./polls";

class PollSeedEnvironmentError extends Schema.TaggedError<PollSeedEnvironmentError>()(
  "PollSeedEnvironmentError",
  { message: Schema.String },
) {}

const client = Layer.scoped(
  PrismaClientService,
  Effect.gen(function* () {
    const databaseUrl = yield* Config.string("DATABASE_URL");
    const stackDatabaseUrl = yield* Config.string("STACK_DATABASE_URL");

    const endpoint = yield* Effect.try({
      try: () => new URL(databaseUrl),
      catch: () =>
        new PollSeedEnvironmentError({
          message: "The poll playground requires a local stack database URL",
        }),
    });
    if (
      databaseUrl !== stackDatabaseUrl ||
      !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname) ||
      !["postgres:", "postgresql:"].includes(endpoint.protocol)
    ) {
      return yield* new PollSeedEnvironmentError({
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

  const result = yield* seedPollPlayground;
  yield* Effect.forEach(
    result.posts,
    ({ id }) => Effect.promise(() => materializePostEvents(db, id)),
    { discard: true },
  );
  yield* Effect.promise(() => materializeTeamFeedEvents(db, result.teamId));
  yield* writeSeedConversationSurfaces([result.teamId]);
  yield* Console.log(JSON.stringify(result, null, 2));
}).pipe(Effect.provide(PrismaService.Default.pipe(Layer.provideMerge(client))), Effect.runPromise);
