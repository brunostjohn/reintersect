import { relations } from "@reintersect/database/drizzle";
import { drizzlePg } from "@reintersect/database/drizzle/pg";
import { type DrizzleDatabase, zeroDrizzle } from "@reintersect/database/zero/drizzle";
import { Config, Context, Effect, Layer, Option, Redacted, Runtime, Schema } from "effect";
import { schema } from "#schema";

const CONNECTION_TIMEOUT_MS = 10_000;
const QUERY_TIMEOUT_MS = 30_000;

const PgErrorCodeSchema = Schema.Struct({ code: Schema.String });

export const makeServerZeroDatabase = (drizzle: DrizzleDatabase) =>
  zeroDrizzle({ ...schema, enableLegacyQueries: false, enableLegacyMutators: false }, drizzle);

export class ServerZeroDatabase extends Context.Tag("@reintersect/zero/ServerZeroDatabase")<
  ServerZeroDatabase,
  ReturnType<typeof makeServerZeroDatabase>
>() {}

export const ServerZeroDatabaseLive = Layer.scoped(
  ServerZeroDatabase,
  Effect.gen(function* () {
    const databaseUrl = yield* Config.redacted("DATABASE_URL");
    const runtime = yield* Effect.runtime<never>();

    const logConnectionError = (message: string) => (error: Error) =>
      Runtime.runFork(runtime)(
        Effect.logWarning(message, {
          name: error.name,
          code: Schema.decodeUnknownOption(PgErrorCodeSchema)(error).pipe(
            Option.map(({ code }) => code),
            Option.getOrUndefined,
          ),
        }),
      );

    const drizzle = yield* Effect.acquireRelease(
      Effect.sync(() => {
        const database = drizzlePg({
          connection: {
            connectionString: Redacted.value(databaseUrl),
            connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
            query_timeout: QUERY_TIMEOUT_MS,
          },
          relations,
        });

        database.$client.on("error", logConnectionError("ServerZero pool idle client errored"));
        database.$client.on("connect", (client) =>
          client.on("error", logConnectionError("ServerZero pool client errored")),
        );

        return database;
      }),
      (database) => Effect.promise(() => database.$client.end()),
    );

    return makeServerZeroDatabase(drizzle);
  }),
);
