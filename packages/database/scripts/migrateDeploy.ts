import type { MigrationFolder, ZeroDdlState } from "#migrationApply/index";
import { Command, FileSystem, Path } from "@effect/platform";
import { BunContext, BunRuntime } from "@effect/platform-bun";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import { Array, Config, Console, Effect, Match, Option, Order, Schema } from "effect";
import { planMigrations, quietScript } from "#migrationApply/index";

class MigrateFailed extends Schema.TaggedError<MigrateFailed>()("MigrateFailed", {
  message: Schema.String,
}) {}

const HistoryRows = Schema.Array(Schema.Struct({ present: Schema.Boolean }));

const AppliedRows = Schema.Array(
  Schema.Struct({ name: Schema.String, finished: Schema.Boolean, rolledBack: Schema.Boolean }),
);

const TriggerRows = Schema.Array(
  Schema.Struct({ name: Schema.String, mode: Schema.Literal("O", "R", "A") }),
);

const NameRows = Schema.Array(Schema.Struct({ name: Schema.String }));

const HISTORY_SQL = `SELECT to_regclass('_prisma_migrations') IS NOT NULL AS present`;

const APPLIED_SQL = `SELECT migration_name AS name, finished_at IS NOT NULL AS finished,
  rolled_back_at IS NOT NULL AS "rolledBack" FROM _prisma_migrations`;

const ZERO_TRIGGERS_SQL = `SELECT e.evtname AS name, e.evtenabled::text AS mode
  FROM pg_event_trigger e JOIN pg_proc f ON f.oid = e.evtfoid
  WHERE e.evtenabled <> 'D' AND EXISTS (
    SELECT 1 FROM pg_proc s WHERE s.pronamespace = f.pronamespace AND s.proname = 'emit_ddl_start'
  ) ORDER BY e.evtname`;

const SNAPSHOT_SHARDS_SQL = `SELECT n.nspname AS name FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE p.proname = 'update_schemas' AND p.pronargs = 0 ORDER BY 1`;

const LOGICAL_SLOTS_SQL = `SELECT slot_name::text AS name FROM pg_replication_slots
  WHERE slot_type = 'logical' AND database = current_database() ORDER BY 1`;

const prismaClient = Effect.acquireRelease(
  Effect.map(
    Config.string("DATABASE_URL"),
    (connectionString) => new PrismaClient({ adapter: new PrismaPg({ connectionString }) }),
  ),
  (db) => Effect.promise(() => db.$disconnect()),
);

const prisma = (...args: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;

    const exitCode = yield* Command.make("prisma", ...args).pipe(
      Command.workingDirectory(path.resolve(import.meta.dirname, "..")),
      Command.stdout("inherit"),
      Command.stderr("inherit"),
      Command.exitCode,
    );

    if (exitCode !== 0) {
      return yield* new MigrateFailed({ message: `prisma ${args.join(" ")} exited ${exitCode}` });
    }
  });

const migrationFolders = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const directory = path.resolve(import.meta.dirname, "..", "prisma", "migrations");
  const folders = yield* Effect.filter(
    Array.sort(yield* fs.readDirectory(directory), Order.string),
    (name) => Effect.map(fs.stat(path.join(directory, name)), ({ type }) => type === "Directory"),
  );

  const migrations = yield* Effect.forEach(folders, (name) => {
    const file = path.join(directory, name, "migration.sql");

    return Effect.if(fs.exists(file), {
      onTrue: () => Effect.map(fs.readFileString(file), (sql) => Option.some({ name, sql })),
      onFalse: () => Effect.succeedNone,
    });
  });

  return Array.getSomes(migrations);
});

const databaseState = Effect.gen(function* () {
  const db = yield* prismaClient;

  const select = <A, I>(sql: string, schema: Schema.Schema<A, I>) =>
    Effect.tryPromise({
      try: () => db.$queryRawUnsafe<unknown>(sql),
      catch: (cause) => new MigrateFailed({ message: String(cause) }),
    }).pipe(Effect.flatMap(Schema.decodeUnknown(schema)));

  const history = yield* select(HISTORY_SQL, HistoryRows);
  const applied = yield* Effect.if(
    Array.some(history, ({ present }) => present),
    {
      onTrue: () => Effect.map(select(APPLIED_SQL, AppliedRows), Option.some),
      onFalse: () => Effect.succeedNone,
    },
  );

  const zero: ZeroDdlState = {
    triggers: yield* select(ZERO_TRIGGERS_SQL, TriggerRows),
    snapshotShards: Array.map(yield* select(SNAPSHOT_SHARDS_SQL, NameRows), ({ name }) => name),
    slots: Array.map(yield* select(LOGICAL_SLOTS_SQL, NameRows), ({ name }) => name),
  };

  return { applied, zero };
}).pipe(Effect.scoped);

interface ApplyQuietlyOptions {
  readonly migration: MigrationFolder;
  readonly zero: ZeroDdlState;
}

const applyQuietly = ({ migration, zero }: ApplyQuietlyOptions) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    const file = yield* fs.makeTempFileScoped({ suffix: ".sql" });

    yield* fs.writeFileString(file, quietScript({ sql: migration.sql, zero }));
    yield* Console.log(
      `Applying ${migration.name} in one transaction with ${zero.triggers.length} Zero DDL trigger(s) paused`,
    );
    yield* prisma("db", "execute", "--file", file);
    yield* prisma("migrate", "resolve", "--applied", migration.name);
  }).pipe(Effect.scoped);

const program = Effect.gen(function* () {
  const migrations = yield* migrationFolders;
  const { applied, zero } = yield* databaseState;

  yield* Match.valueTags(planMigrations({ migrations, applied, zero }), {
    PrismaOnly: ({ reason }) => Console.log(`Leaving migrations to Prisma: ${reason}`),
    Quiet: (plan) =>
      Effect.zipRight(
        Effect.forEach(plan.migrations, (migration) => applyQuietly({ migration, zero }), {
          discard: true,
        }),
        Console.log(`${plan.remaining} pending migration(s) left to Prisma`),
      ),
  });
  yield* prisma("migrate", "deploy");
});

BunRuntime.runMain(program.pipe(Effect.provide(BunContext.layer)));
