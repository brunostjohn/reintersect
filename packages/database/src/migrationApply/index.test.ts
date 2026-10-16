import type { AppliedMigrationRow, ZeroDdlState } from "./index.ts";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { planMigrations, quietScript, runsInOneTransaction } from "./index.ts";

const ZERO: ZeroDdlState = {
  triggers: [
    { name: "z_live_ddl_start_0", mode: "O" },
    { name: "z_live_ddl_end_0", mode: "O" },
  ],
  snapshotShards: ["z_live_0"],
  slots: ["z_live_0_a"],
};

const APPLIED: ReadonlyArray<AppliedMigrationRow> = [
  { name: "20261201120000_first", finished: true, rolledBack: false },
];

const FIRST = { name: "20261201120000_first", sql: "CREATE TABLE a ();" };
const SECOND = { name: "20261202120000_second", sql: 'ALTER TABLE "Actor" ADD COLUMN x TEXT;' };
const CONCURRENT = {
  name: "20261203120000_concurrent",
  sql: 'CREATE INDEX CONCURRENTLY IF NOT EXISTS "a_idx" ON a (id);',
};
const THIRD = { name: "20261204120000_third", sql: "CREATE TABLE c ();" };

describe("runsInOneTransaction", () => {
  it("accepts plpgsql bodies that open blocks with BEGIN", () => {
    expect(
      runsInOneTransaction(
        "CREATE FUNCTION f() RETURNS trigger AS $$\nBEGIN\n  RETURN NEW;\nEND;\n$$ LANGUAGE plpgsql;",
      ),
    ).toBe(true);
  });

  it("rejects explicit transaction control and concurrent index builds", () => {
    expect(runsInOneTransaction('BEGIN;\nDROP INDEX "a_idx";\nCOMMIT;')).toBe(false);
    expect(runsInOneTransaction(CONCURRENT.sql)).toBe(false);
  });
});

describe("planMigrations", () => {
  it("applies pending migrations quietly up to the first that needs Prisma", () => {
    expect(
      planMigrations({
        migrations: [FIRST, SECOND, CONCURRENT, THIRD],
        applied: Option.some(APPLIED),
        zero: ZERO,
      }),
    ).toEqual({ _tag: "Quiet", migrations: [SECOND], remaining: 2 });
  });

  it("re-applies a rolled back migration", () => {
    expect(
      planMigrations({
        migrations: [FIRST, SECOND],
        applied: Option.some([{ name: FIRST.name, finished: true, rolledBack: true }]),
        zero: ZERO,
      }),
    ).toEqual({ _tag: "Quiet", migrations: [FIRST, SECOND], remaining: 0 });
  });

  it("leaves a database without history, a failed migration or no Zero shard to Prisma", () => {
    const migrations = [FIRST, SECOND];

    expect(planMigrations({ migrations, applied: Option.none(), zero: ZERO })._tag).toBe(
      "PrismaOnly",
    );
    expect(
      planMigrations({
        migrations,
        applied: Option.some([{ name: FIRST.name, finished: false, rolledBack: false }]),
        zero: ZERO,
      }),
    ).toEqual({ _tag: "PrismaOnly", reason: `${FIRST.name} failed earlier` });
    expect(
      planMigrations({
        migrations,
        applied: Option.some(APPLIED),
        zero: { triggers: [], snapshotShards: [], slots: [] },
      })._tag,
    ).toBe("PrismaOnly");
  });

  it("leaves migrations to Prisma when a replication slot belongs to no snapshot shard", () => {
    expect(
      planMigrations({
        migrations: [FIRST, SECOND],
        applied: Option.some(APPLIED),
        zero: { ...ZERO, slots: ["z_live_0_a", "z_old_0_b"] },
      }),
    ).toEqual({
      _tag: "PrismaOnly",
      reason: "replication slot z_old_0_b belongs to no Zero shard",
    });
  });

  it("leaves migrations to Prisma when the first pending one cannot run in one transaction", () => {
    expect(
      planMigrations({
        migrations: [FIRST, CONCURRENT, THIRD],
        applied: Option.some(APPLIED),
        zero: ZERO,
      }),
    ).toEqual({
      _tag: "PrismaOnly",
      reason: `${CONCURRENT.name} has to run outside a single transaction`,
    });
  });
});

describe("quietScript", () => {
  it("pauses the Zero triggers around the migration and ends with one snapshot", () => {
    expect(
      quietScript({ sql: SECOND.sql, zero: { ...ZERO, triggers: [{ name: 'a"b', mode: "A" }] } }),
    ).toBe(
      [
        "BEGIN;",
        'ALTER EVENT TRIGGER "a""b" DISABLE;',
        SECOND.sql,
        ";",
        'ALTER EVENT TRIGGER "a""b" ENABLE ALWAYS;',
        'SELECT "z_live_0".update_schemas();',
        "COMMIT;",
      ].join("\n"),
    );
  });
});
