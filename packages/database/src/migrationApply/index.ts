import type {
  EventTriggerMode,
  MigrationFolder,
  MigrationPlan,
  PlanMigrationsOptions,
  QuietScriptOptions,
  ZeroDdlState,
} from "./types.ts";
import { Array, Option, pipe } from "effect";

export type {
  AppliedMigrationRow,
  EventTriggerMode,
  MigrationFolder,
  MigrationPlan,
  ZeroDdlState,
  ZeroEventTrigger,
} from "./types.ts";

const TRANSACTION_CONTROL = /^\s*(BEGIN|START\s+TRANSACTION|COMMIT|ROLLBACK)\s*;/im;

const OUTSIDE_TRANSACTION = /\bCONCURRENTLY\b/i;

const ENABLE_CLAUSE: Record<EventTriggerMode, string> = {
  O: "ENABLE",
  R: "ENABLE REPLICA",
  A: "ENABLE ALWAYS",
};

export const runsInOneTransaction = (sql: string) =>
  !(TRANSACTION_CONTROL.test(sql) || OUTSIDE_TRANSACTION.test(sql));

const strayReplicationSlot = ({ slots, snapshotShards }: ZeroDdlState) =>
  Array.findFirst(
    slots,
    (slot) => !Array.some(snapshotShards, (shard) => slot.startsWith(`${shard}_`)),
  );

const prismaOnly = (reason: string): MigrationPlan => ({ _tag: "PrismaOnly", reason });

const quietPlan = (pending: ReadonlyArray<MigrationFolder>): MigrationPlan => {
  const quiet = Array.takeWhile(pending, ({ sql }) => runsInOneTransaction(sql));

  return Option.match(Array.head(pending), {
    onNone: () => prismaOnly("no pending migrations"),
    onSome: (first) =>
      Array.isNonEmptyReadonlyArray(quiet)
        ? { _tag: "Quiet", migrations: quiet, remaining: pending.length - quiet.length }
        : prismaOnly(`${first.name} has to run outside a single transaction`),
  });
};

export const planMigrations = ({ migrations, applied, zero }: PlanMigrationsOptions) =>
  Option.match(applied, {
    onNone: () => prismaOnly("the database has no migration history yet"),
    onSome: (rows) =>
      pipe(
        Array.findFirst(rows, (row) => !(row.finished || row.rolledBack)),
        Option.map(({ name }) => `${name} failed earlier`),
        Option.orElse(() =>
          Option.as(
            Option.liftPredicate(zero.snapshotShards, Array.isEmptyReadonlyArray),
            "no Zero shard with a schema snapshot hook",
          ),
        ),
        Option.orElse(() =>
          Option.map(
            strayReplicationSlot(zero),
            (slot) => `replication slot ${slot} belongs to no Zero shard`,
          ),
        ),
        Option.match({
          onSome: prismaOnly,
          onNone: () => {
            const done = new Set(
              Array.filterMap(rows, (row) =>
                row.finished && !row.rolledBack ? Option.some(row.name) : Option.none(),
              ),
            );

            return quietPlan(Array.filter(migrations, ({ name }) => !done.has(name)));
          },
        }),
      ),
  });

const identifier = (name: string) => `"${name.replaceAll('"', '""')}"`;

export const quietScript = ({ sql, zero }: QuietScriptOptions) =>
  pipe(
    [
      "BEGIN;",
      ...Array.map(zero.triggers, ({ name }) => `ALTER EVENT TRIGGER ${identifier(name)} DISABLE;`),
      sql.trimEnd(),
      ";",
      ...Array.map(
        zero.triggers,
        ({ name, mode }) => `ALTER EVENT TRIGGER ${identifier(name)} ${ENABLE_CLAUSE[mode]};`,
      ),
      ...Array.map(zero.snapshotShards, (shard) => `SELECT ${identifier(shard)}.update_schemas();`),
      "COMMIT;",
    ],
    Array.join("\n"),
  );
