import type { FileSystem, Path as PlatformPath } from "@effect/platform";
import type { AiObservability } from "@reintersect/effect/services";
import type { OpenRouterLive } from "#ai";
import { cwd } from "node:process";
import { Command, Path } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { AgentMemory } from "@reintersect/agent-memory";
import { MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory/access";
import { PrismaClient, PrismaClientService, PrismaService } from "@reintersect/database";
import { VECTOR_EXTENSION_SQL } from "@reintersect/database/dbObjects";
import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Config, Effect, Layer, Schema } from "effect";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { EvalSubscriptionLive } from "#evals/subscriptionLayer";

const DATABASE_PACKAGE_DIRECTORY = "../../packages/database";
const PRISMA_SCHEMA_DIRECTORY = "prisma";
const PLACEHOLDER_DATABASE_URL = "postgresql://placeholder:5432/placeholder";
const SCHEMA_SQL_MARKER = "CREATE TABLE";
const LOOPBACK_HOSTS = ["127.0.0.1", "localhost", "::1", "[::1]"];

class MemoryBenchSchemaError extends Schema.TaggedError<MemoryBenchSchemaError>()(
  "MemoryBenchSchemaError",
  { message: Schema.String },
) {}

class MemoryBenchMeilisearchHostError extends Schema.TaggedError<MemoryBenchMeilisearchHostError>()(
  "MemoryBenchMeilisearchHostError",
  { host: Schema.String, message: Schema.String },
) {}

export const benchmarkMeilisearchUrl = Effect.gen(function* () {
  const url = yield* Config.url("MEILISEARCH_URL");

  return Array.contains(LOOPBACK_HOSTS, url.hostname)
    ? url
    : yield* new MemoryBenchMeilisearchHostError({
        host: url.hostname,
        message: `the benchmark writes throwaway organisations into Meilisearch and refuses to run against ${url.hostname}: point MEILISEARCH_URL at this worktree's local instance`,
      });
});

const schemaGenerationFailed = (reason: string) =>
  new MemoryBenchSchemaError({
    message: `the benchmark database schema could not be generated with "prisma migrate diff" from ${DATABASE_PACKAGE_DIRECTORY}: ${reason}`,
  });

const benchmarkSchemaSql = Effect.gen(function* () {
  const path = yield* Path.Path;

  const databaseUrl = yield* Config.string("DATABASE_URL").pipe(
    Config.withDefault(PLACEHOLDER_DATABASE_URL),
  );
  const databaseDirectory = path.resolve(cwd(), DATABASE_PACKAGE_DIRECTORY);
  const sql = yield* Command.make(
    "prisma",
    "migrate",
    "diff",
    "--from-empty",
    "--to-schema",
    path.join(databaseDirectory, PRISMA_SCHEMA_DIRECTORY),
    "--script",
  ).pipe(
    Command.workingDirectory(databaseDirectory),
    Command.env({ DATABASE_URL: databaseUrl }),
    Command.string,
    Effect.catchTags({
      BadArgument: (error) => schemaGenerationFailed(error.message),
      SystemError: (error) => schemaGenerationFailed(error.message),
    }),
  );

  return sql.includes(SCHEMA_SQL_MARKER)
    ? sql
    : yield* schemaGenerationFailed("the generated script creates no tables");
});

const BenchmarkPrismaClientLive = Layer.scoped(
  PrismaClientService,
  Effect.gen(function* () {
    const sql = yield* benchmarkSchemaSql;
    const pglite = new PGlite({ extensions: { vector } });

    yield* Effect.promise(() => pglite.waitReady);
    yield* Effect.promise(() => pglite.exec(`${VECTOR_EXTENSION_SQL}\n${sql}`));
    yield* Effect.addFinalizer(() => Effect.promise(() => pglite.close()));

    // @ts-expect-error the Prisma driver adapter type does not match the generated client options
    return new PrismaClient({ adapter: new PrismaPGlite(pglite) });
  }),
).pipe(Layer.provide(BunContext.layer));

const BenchmarkDatabaseLive = PrismaService.Default.pipe(
  Layer.provideMerge(BenchmarkPrismaClientLive),
);

const BenchmarkMeilisearchLive = Layer.unwrapEffect(
  Effect.as(benchmarkMeilisearchUrl, MeilisearchService.Default),
);

export const EvalBenchmarkLive = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      BenchmarkDatabaseLive,
      BenchmarkMeilisearchLive,
      MemoryRepositoryAccessAllowAll,
      EvalSubscriptionLive,
    ),
  ),
);

export type WithBenchmarkRequirements =
  | FileSystem.FileSystem
  | PlatformPath.Path
  | AiObservability
  | Layer.Layer.Success<typeof OpenRouterLive>
  | Layer.Layer.Success<typeof EvalBenchmarkLive>;
