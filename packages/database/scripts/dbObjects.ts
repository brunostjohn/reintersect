import process from "node:process";
import { Command, FileSystem, Path } from "@effect/platform";
import { BunContext, BunRuntime } from "@effect/platform-bun";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import {
  Array,
  Config,
  Console,
  DateTime,
  Effect,
  Match,
  Option,
  Order,
  pipe,
  Schema,
} from "effect";
import {
  allObjects,
  DB_OBJECT_GROUPS,
  missingOrStaleMarkers,
  readMigrationMarkers,
  renderObjects,
  renderStatements,
} from "#dbObjects/index";
import { checkDbObjects, expectedShapes } from "#dbObjects/scratch";

class UsageError extends Schema.TaggedError<UsageError>()("UsageError", {
  message: Schema.String,
}) {}

class ApplyFailed extends Schema.TaggedError<ApplyFailed>()("ApplyFailed", {
  message: Schema.String,
}) {}

class CheckFailed extends Schema.TaggedError<CheckFailed>()("CheckFailed", {
  findings: Schema.Number,
}) {}

const USAGE =
  "usage: bun scripts/dbObjects.ts migration <name> [--append <folder>] | reference | apply | check";
const PLACEHOLDER_DATABASE_URL = "postgresql://placeholder:5432/placeholder";
const MIGRATION_NAME = /^[a-z0-9_]+$/;
const MIGRATION_FOLDER = /^(\d{4})(\d{2})(\d{2})\d{6}_/;

const nextMigrationTimestamp = (folders: ReadonlyArray<string>) =>
  pipe(
    Array.filterMap(folders, (folder) => Option.fromNullable(MIGRATION_FOLDER.exec(folder))),
    Array.last,
    Option.map(([, year, month, day]) =>
      DateTime.unsafeMake({ year: Number(year), month: Number(month), day: Number(day) }),
    ),
    Option.map((date) => DateTime.add(date, { days: 1 })),
    Option.map((date) => `${DateTime.formatIsoDateUtc(date).replaceAll("-", "")}120000`),
  );

const schemaSql = Effect.gen(function* () {
  const path = yield* Path.Path;

  const databaseUrl = yield* Config.string("DATABASE_URL").pipe(
    Config.withDefault(PLACEHOLDER_DATABASE_URL),
  );

  return yield* Command.make(
    "prisma",
    "migrate",
    "diff",
    "--from-empty",
    "--to-schema",
    "./prisma",
    "--script",
  ).pipe(
    Command.workingDirectory(path.resolve(import.meta.dirname, "..")),
    Command.env({ DATABASE_URL: databaseUrl }),
    Command.string,
  );
});

const reference = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const shapes = yield* expectedShapes({ groups: DB_OBJECT_GROUPS, schemaSql: yield* schemaSql });

  yield* fs.writeFileString(
    path.resolve(import.meta.dirname, "..", "src", "dbObjects", "reference.json"),
    `${JSON.stringify(shapes, null, 2)}\n`,
  );
  yield* Console.log("Wrote src/dbObjects/reference.json");
});

const migration = (args: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const name = yield* Option.match(
      Option.filter(Array.head(args), (value) => MIGRATION_NAME.test(value)),
      {
        onNone: () => Effect.fail(new UsageError({ message: USAGE })),
        onSome: Effect.succeed,
      },
    );
    const appendTo = Option.flatMap(
      Array.findFirstIndex(args, (arg) => arg === "--append"),
      (index) => Array.get(args, index + 1),
    );
    const migrationsDir = path.resolve(import.meta.dirname, "..", "prisma", "migrations");
    const pending = missingOrStaleMarkers(DB_OBJECT_GROUPS, readMigrationMarkers(migrationsDir));

    if (pending.length === 0) {
      return yield* Console.log("Every registered database object has a current migration marker.");
    }

    const sql = `${renderObjects(pending)}\n`;

    yield* Option.match(appendTo, {
      onSome: (folder) =>
        Effect.gen(function* () {
          const file = path.join(migrationsDir, folder, "migration.sql");
          const existing = yield* fs.readFileString(file);

          yield* fs.writeFileString(file, `${existing.trimEnd()}\n\n${sql}`);
          yield* Console.log(`Appended ${pending.length} object(s) to ${folder}/migration.sql`);
        }),
      onNone: () =>
        Effect.gen(function* () {
          const folders = Array.sort(yield* fs.readDirectory(migrationsDir), Order.string);
          const timestamp = yield* Option.match(nextMigrationTimestamp(folders), {
            onNone: () => Effect.fail(new UsageError({ message: "No existing migrations found" })),
            onSome: Effect.succeed,
          });
          const folder = `${timestamp}_${name}`;

          yield* fs.makeDirectory(path.join(migrationsDir, folder));
          yield* fs.writeFileString(path.join(migrationsDir, folder, "migration.sql"), sql);
          yield* Console.log(`Wrote ${pending.length} object(s) to ${folder}/migration.sql`);
        }),
    });
    yield* reference;
  });

const APPLY_TRANSACTION_MAX_WAIT_MS = 10_000;

const APPLY_TRANSACTION_TIMEOUT_MS = 60_000;

const prismaClient = Effect.acquireRelease(
  Effect.map(
    Config.string("DATABASE_URL"),
    (connectionString) =>
      new PrismaClient({
        adapter: new PrismaPg({ connectionString }),
        transactionOptions: {
          maxWait: APPLY_TRANSACTION_MAX_WAIT_MS,
          timeout: APPLY_TRANSACTION_TIMEOUT_MS,
        },
      }),
  ),
  (db) => Effect.promise(() => db.$disconnect()),
);

const apply = Effect.gen(function* () {
  const db = yield* prismaClient;

  const statements = allObjects(DB_OBJECT_GROUPS).flatMap(renderStatements);

  yield* Effect.tryPromise({
    try: () => db.$transaction(statements.map((statement) => db.$executeRawUnsafe(statement))),
    catch: (cause) => new ApplyFailed({ message: String(cause) }),
  });
  yield* Console.log(`Applied ${statements.length} database object statement(s).`);
}).pipe(Effect.scoped);

const check = Effect.gen(function* () {
  const db = yield* prismaClient;

  const findings = yield* checkDbObjects({
    groups: DB_OBJECT_GROUPS,
    schemaSql: yield* schemaSql,
    execute: (sql) => db.$queryRawUnsafe<ReadonlyArray<Record<string, unknown>>>(sql),
  });

  yield* Effect.forEach(findings, ({ kind, name, problem }) =>
    Console.error(`${kind} ${name}: ${problem}`),
  );

  if (findings.length > 0) {
    return yield* new CheckFailed({ findings: findings.length });
  }

  yield* Console.log("Database objects match the registry.");
}).pipe(Effect.scoped);

const [command, ...commandArgs] = process.argv.slice(2);

const program = Match.value(command).pipe(
  Match.when("migration", () => migration(commandArgs)),
  Match.when("reference", () => reference),
  Match.when("apply", () => apply),
  Match.when("check", () => check),
  Match.orElse(() => Effect.fail(new UsageError({ message: USAGE }))),
);

BunRuntime.runMain(program.pipe(Effect.provide(BunContext.layer)));
