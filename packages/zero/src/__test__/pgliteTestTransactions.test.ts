import { describe, expect, it } from "@effect/vitest";
import { PrismaClientService } from "@reintersect/database";
import { Effect, Exit } from "effect";
import { vi } from "vitest";
import { BRUNO_USER_ID, createAllDbsLayer, PgliteTestService } from "./db";
import { TransactionalTestPGlite } from "./pgliteTestTransactions";

const SEEDED = createAllDbsLayer({ seed: true });
const UNSEEDED = createAllDbsLayer({ seed: false });

const attempt = <A>(run: () => Promise<A>) => Effect.promise(run).pipe(Effect.exit);

const readFirstName = Effect.gen(function* () {
  const { pglite } = yield* PgliteTestService;

  const result = yield* Effect.promise(() =>
    pglite.query<{ firstName: string | null }>(`SELECT "firstName" FROM "user" WHERE id = $1`, [
      BRUNO_USER_ID,
    ]),
  );

  return result.rows[0]?.firstName ?? null;
});

const tableExists = (name: string) =>
  Effect.gen(function* () {
    const { pglite } = yield* PgliteTestService;

    const result = yield* Effect.promise(() =>
      pglite.query<{ exists: boolean }>("SELECT to_regclass($1) IS NOT NULL AS exists", [name]),
    );

    return result.rows[0]?.exists ?? false;
  });

const readSetting = Effect.gen(function* () {
  const { pglite } = yield* PgliteTestService;

  const result = yield* Effect.promise(() =>
    pglite.query<{ value: string | null }>(
      `SELECT current_setting('reintersect.test_flag', true) AS value`,
    ),
  );

  return result.rows[0]?.value ?? null;
});

describe("TransactionalTestPGlite isolation", () => {
  it.effect("runs each test inside an open test transaction on the shared instance", () =>
    Effect.gen(function* () {
      const { pglite } = yield* PgliteTestService;

      expect(pglite).toBeInstanceOf(TransactionalTestPGlite);
      expect((pglite as TransactionalTestPGlite).inTestTransaction).toBe(true);
    }).pipe(Effect.provide(SEEDED)),
  );

  it.effect("mutates seed rows, creates a table and sets a session value", () =>
    Effect.gen(function* () {
      const { pglite } = yield* PgliteTestService;

      yield* Effect.promise(() =>
        pglite.query(`UPDATE "user" SET "firstName" = 'Leaked' WHERE id = $1`, [BRUNO_USER_ID]),
      );
      yield* Effect.promise(() => pglite.exec("CREATE TABLE leaked_table (id int)"));
      yield* Effect.promise(() => pglite.exec(`SET reintersect.test_flag = 'leaked'`));

      expect(yield* readFirstName).toBe("Leaked");
      expect(yield* tableExists("leaked_table")).toBe(true);
      expect(yield* readSetting).toBe("leaked");
    }).pipe(Effect.provide(SEEDED)),
  );

  it.effect("sees none of the previous test's rows, DDL or session settings", () =>
    Effect.gen(function* () {
      expect(yield* readFirstName).not.toBe("Leaked");
      expect(yield* tableExists("leaked_table")).toBe(false);
      expect(yield* readSetting).toBeOneOf([null, ""]);
    }).pipe(Effect.provide(SEEDED)),
  );

  it.effect("keeps working after a failing statement", () =>
    Effect.gen(function* () {
      const { pglite } = yield* PgliteTestService;

      const failed = yield* Effect.promise(() =>
        pglite.query("SELECT * FROM table_that_does_not_exist"),
      ).pipe(Effect.exit);

      expect(Exit.isFailure(failed)).toBe(true);
      expect(yield* readFirstName).not.toBeNull();
    }).pipe(Effect.provide(SEEDED)),
  );

  it.effect("rolls back a failed Prisma interactive transaction without poisoning the test", () =>
    Effect.gen(function* () {
      const prisma = yield* PrismaClientService;

      const failed = yield* Effect.promise(() =>
        prisma.$transaction(async (tx) => {
          await tx.user.update({ where: { id: BRUNO_USER_ID }, data: { firstName: "Partial" } });
          throw new Error("abort");
        }),
      ).pipe(Effect.exit);

      expect(Exit.isFailure(failed)).toBe(true);
      expect(yield* readFirstName).not.toBe("Partial");

      yield* Effect.promise(() =>
        prisma.$transaction(async (tx) => {
          await tx.user.update({ where: { id: BRUNO_USER_ID }, data: { firstName: "Committed" } });
        }),
      );

      expect(yield* readFirstName).toBe("Committed");
    }).pipe(Effect.provide(SEEDED)),
  );

  it.effect("supports tx.rollback and a statement failure inside pglite.transaction", () =>
    Effect.gen(function* () {
      const { pglite } = yield* PgliteTestService;

      yield* Effect.promise(() =>
        pglite.transaction(async (tx) => {
          await tx.query(`UPDATE "user" SET "firstName" = 'RolledBack' WHERE id = $1`, [
            BRUNO_USER_ID,
          ]);
          await tx.rollback();
        }),
      );

      expect(yield* readFirstName).not.toBe("RolledBack");

      const failed = yield* Effect.promise(() =>
        pglite.transaction(async (tx) => {
          await tx.query(`UPDATE "user" SET "firstName" = 'Aborted' WHERE id = $1`, [
            BRUNO_USER_ID,
          ]);
          await tx.query("SELECT * FROM table_that_does_not_exist");
        }),
      ).pipe(Effect.exit);

      expect(Exit.isFailure(failed)).toBe(true);
      expect(yield* readFirstName).not.toBe("Aborted");
    }).pipe(Effect.provide(SEEDED)),
  );

  it.scopedLive("serializes a top-level query behind an open transaction", () =>
    Effect.gen(function* () {
      const { pglite } = yield* PgliteTestService;

      const order: string[] = [];

      yield* Effect.promise(async () => {
        const transaction = pglite.transaction(async (tx) => {
          await tx.query("SELECT 1");
          await new Promise((resolve) => setTimeout(resolve, 20));
          order.push("transaction");
        });
        const query = pglite.query("SELECT 1").then(() => {
          order.push("query");
        });
        await Promise.all([transaction, query]);
      });

      expect(order).toStrictEqual(["transaction", "query"]);
    }).pipe(Effect.provide(SEEDED)),
  );

  it.effect("ends transaction-local settings when an emulated transaction commits", () =>
    Effect.gen(function* () {
      const { pglite } = yield* PgliteTestService;

      yield* Effect.promise(() =>
        pglite.transaction(async (tx) => {
          await tx.query("SELECT set_config('reintersect.test_flag', 'inside', true)");
          const inside = await tx.query<{ value: string }>(
            "SELECT current_setting('reintersect.test_flag', true) AS value",
          );
          expect(inside.rows[0]?.value).toBe("inside");
        }),
      );

      expect(yield* readSetting).toBeOneOf([null, ""]);

      yield* Effect.promise(() =>
        pglite.query("SELECT set_config('reintersect.test_flag', 'statement', true)"),
      );

      expect(yield* readSetting).toBeOneOf([null, ""]);
    }).pipe(Effect.provide(SEEDED)),
  );

  it.effect(
    "rejects transaction control statements but allows plpgsql bodies, literals and comments",
    () =>
      Effect.gen(function* () {
        const { pglite } = yield* PgliteTestService;

        const commit = yield* attempt(() => pglite.exec("COMMIT"));
        const begin = yield* attempt(() => pglite.query("BEGIN"));
        const body = yield* attempt(() =>
          pglite.exec(
            "CREATE FUNCTION rei_test_noop() RETURNS void AS $$ BEGIN RETURN; END $$ LANGUAGE plpgsql",
          ),
        );

        const literals = yield* attempt(() =>
          pglite.query(
            `SELECT 'Hello; end of story' AS a, 'a; commit' AS "b; rollback" -- ; BEGIN\n /* ; END */`,
          ),
        );
        const commitAfterComment = yield* attempt(() => pglite.exec("/* note */ COMMIT"));
        const commitAfterDollarLiteral = yield* attempt(() =>
          pglite.exec("SELECT '$$'; COMMIT; SELECT '$$'"),
        );
        const commitAfterEscapeString = yield* attempt(() =>
          pglite.exec("SELECT E'\\''; COMMIT; SELECT 1"),
        );
        const abort = yield* attempt(() => pglite.exec("ABORT"));

        expect(Exit.isFailure(commit)).toBe(true);
        expect(Exit.isFailure(begin)).toBe(true);
        expect(Exit.isSuccess(body)).toBe(true);
        expect(Exit.isSuccess(literals)).toBe(true);
        expect(Exit.isFailure(commitAfterComment)).toBe(true);
        expect(Exit.isFailure(commitAfterDollarLiteral)).toBe(true);
        expect(Exit.isFailure(commitAfterEscapeString)).toBe(true);
        expect(Exit.isFailure(abort)).toBe(true);
        expect((pglite as TransactionalTestPGlite).inTestTransaction).toBe(true);
        expect(yield* readFirstName).not.toBeNull();
      }).pipe(Effect.provide(SEEDED)),
  );

  it.effect("rejects a released fixture reference after the next fixture begins", () =>
    Effect.gen(function* () {
      const previous = yield* Effect.gen(function* () {
        return (yield* PgliteTestService).pglite;
      }).pipe(Effect.provide(SEEDED));

      yield* Effect.gen(function* () {
        const late = yield* attempt(() =>
          previous.query(`UPDATE "user" SET "firstName" = 'LateLeak' WHERE id = $1`, [
            BRUNO_USER_ID,
          ]),
        );
        expect(Exit.isFailure(late)).toBe(true);
        expect(yield* readFirstName).not.toBe("LateLeak");
      }).pipe(Effect.provide(SEEDED));
    }),
  );

  it.effect("rejects captured methods and restores spies before the next fixture", () =>
    Effect.gen(function* () {
      const previous = yield* Effect.gen(function* () {
        const { pglite } = yield* PgliteTestService;

        const query = pglite.query.bind(pglite);
        const transaction = pglite.transaction.bind(pglite);
        const spy = vi.spyOn(pglite, "query").mockImplementation((...args) => query(...args));
        yield* Effect.promise(() => pglite.query("SELECT 1"));
        expect(spy).toHaveBeenCalled();
        return { query, transaction };
      }).pipe(Effect.provide(SEEDED));

      yield* Effect.gen(function* () {
        const lateQuery = yield* attempt(() => previous.query("SELECT 1"));
        const lateTransaction = yield* attempt(() =>
          previous.transaction((tx) => tx.query("SELECT 1")),
        );
        expect(Exit.isFailure(lateQuery)).toBe(true);
        expect(Exit.isFailure(lateTransaction)).toBe(true);
        expect(yield* readFirstName).not.toBeNull();
      }).pipe(Effect.provide(SEEDED));
    }),
  );

  it.effect("restores transaction-local time zones after statements and transactions", () =>
    Effect.gen(function* () {
      const { pglite } = yield* PgliteTestService;
      const readTimezone = Effect.promise(() =>
        pglite.query<{ value: string }>("SELECT current_setting('TimeZone') AS value"),
      ).pipe(Effect.map((result) => result.rows[0]?.value));
      const before = yield* readTimezone;

      yield* Effect.promise(() =>
        pglite.transaction((tx) => tx.exec("SET LOCAL TIME ZONE 'Pacific/Honolulu'")),
      );
      expect(yield* readTimezone).toBe(before);
      yield* Effect.promise(() => pglite.exec("SET LOCAL TIME ZONE 'Pacific/Honolulu'"));
      expect(yield* readTimezone).toBe(before);
    }).pipe(Effect.provide(SEEDED)),
  );

  it.effect("ends standard transaction-local settings when an emulated transaction commits", () =>
    Effect.gen(function* () {
      const { pglite } = yield* PgliteTestService;
      const readTimeout = Effect.promise(() =>
        pglite.query<{ value: string }>("SELECT current_setting('statement_timeout') AS value"),
      ).pipe(Effect.map((result) => result.rows[0]?.value));
      const before = yield* readTimeout;

      yield* Effect.promise(() =>
        pglite.transaction(async (tx) => {
          await tx.exec("SET LOCAL statement_timeout = '777ms'");
          await tx.exec("SET LOCAL TIME ZONE 'UTC'");
        }),
      );
      const afterTransaction = yield* readTimeout;
      yield* Effect.promise(() => pglite.exec("SET LOCAL statement_timeout = '888ms'"));
      const afterStatement = yield* readTimeout;

      expect(afterTransaction).toBe(before);
      expect(afterStatement).toBe(before);
    }).pipe(Effect.provide(SEEDED)),
  );

  it.effect("tolerates out-of-order and repeated release of nested test transactions", () =>
    Effect.gen(function* () {
      const { pglite } = yield* PgliteTestService;

      const shared = pglite as TransactionalTestPGlite;
      const releaseFirst = yield* Effect.promise(() => shared.beginTestTransaction());
      const releaseSecond = yield* Effect.promise(() => shared.beginTestTransaction());

      yield* Effect.promise(() =>
        pglite.query(`UPDATE "user" SET "firstName" = 'Nested' WHERE id = $1`, [BRUNO_USER_ID]),
      );
      yield* Effect.promise(releaseFirst);
      yield* Effect.promise(releaseSecond);
      yield* Effect.promise(releaseSecond);

      expect(shared.inTestTransaction).toBe(true);
      expect(yield* readFirstName).not.toBe("Nested");
    }).pipe(Effect.provide(SEEDED)),
  );

  it.effect("gives concurrently acquired test transactions their own savepoints", () =>
    Effect.gen(function* () {
      const pglite = new TransactionalTestPGlite();
      yield* Effect.promise(() => pglite.exec("CREATE TABLE concurrent_write (id int)"));
      const [outer, inner] = yield* Effect.promise(() =>
        Promise.all([pglite.beginTestTransaction(), pglite.beginTestTransaction()]),
      );
      yield* Effect.promise(() => pglite.query("INSERT INTO concurrent_write VALUES (1)"));
      yield* Effect.promise(inner);
      const rows = yield* Effect.promise(() =>
        pglite.query<{ count: number }>("SELECT count(*)::int AS count FROM concurrent_write"),
      );
      yield* Effect.promise(outer);
      yield* Effect.promise(() => pglite.close());

      expect(rows.rows[0]?.count).toBe(0);
    }),
  );

  it.effect("applies the transaction control guard inside pglite.transaction()", () =>
    Effect.gen(function* () {
      const { pglite } = yield* PgliteTestService;

      const commit = yield* attempt(() => pglite.transaction((tx) => tx.exec("COMMIT")));
      const rollback = yield* attempt(() => pglite.transaction((tx) => tx.query("ROLLBACK")));
      const isolation = yield* attempt(() =>
        pglite.transaction(async (tx) => {
          await tx.exec("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
          await tx.query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
        }),
      );

      expect(Exit.isFailure(commit)).toBe(true);
      expect(Exit.isFailure(rollback)).toBe(true);
      expect(Exit.isSuccess(isolation)).toBe(true);
      expect((pglite as TransactionalTestPGlite).inTestTransaction).toBe(true);
      expect(yield* readFirstName).not.toBeNull();
    }).pipe(Effect.provide(SEEDED)),
  );

  it.effect("skips only a lone SET TRANSACTION ISOLATION LEVEL statement", () =>
    Effect.gen(function* () {
      const { pglite } = yield* PgliteTestService;

      const combined = yield* attempt(() =>
        pglite.exec("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE; SELECT 1"),
      );
      const lone = yield* attempt(() =>
        pglite.exec("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ"),
      );
      const writeAfterReadOnly = yield* attempt(() =>
        pglite.transaction(async (tx) => {
          await tx.exec("SET TRANSACTION READ ONLY");
          await tx.query(`UPDATE "user" SET "firstName" = 'Readonly' WHERE id = $1`, [
            BRUNO_USER_ID,
          ]);
        }),
      );

      expect(Exit.isFailure(combined)).toBe(true);
      expect(Exit.isSuccess(lone)).toBe(true);
      expect(Exit.isFailure(writeAfterReadOnly)).toBe(true);
    }).pipe(Effect.provide(SEEDED)),
  );

  it.effect("rejects work that outlives its test transaction", () =>
    Effect.gen(function* () {
      const pglite = new TransactionalTestPGlite();
      yield* Effect.promise(() => pglite.exec("CREATE TABLE late_write (id int)"));
      const release = yield* Effect.promise(() => pglite.beginTestTransaction());
      yield* Effect.promise(release);

      const late = yield* attempt(() => pglite.query("INSERT INTO late_write VALUES (1)"));
      const next = yield* Effect.promise(() => pglite.beginTestTransaction());

      const rows = yield* Effect.promise(() =>
        pglite.query<{ count: number }>("SELECT count(*)::int AS count FROM late_write"),
      );
      yield* Effect.promise(next);
      yield* Effect.promise(() => pglite.close());

      expect(Exit.isFailure(late)).toBe(true);
      expect(rows.rows[0]?.count).toBe(0);
    }),
  );

  it.scopedLive(
    "fails a release that times out and keeps the stuck callback out of the next test",
    () =>
      Effect.gen(function* () {
        const pglite = new TransactionalTestPGlite();
        yield* Effect.promise(() => pglite.exec("CREATE TABLE stuck_write (id int)"));
        const release = yield* Effect.promise(() => pglite.beginTestTransaction());
        const gate = Promise.withResolvers<void>();
        const stuck = pglite.transaction(async (tx) => {
          await gate.promise;
          await tx.query("INSERT INTO stuck_write VALUES (1)");
        });

        const released = yield* attempt(release);
        const next = yield* Effect.promise(() => pglite.beginTestTransaction());
        gate.resolve();
        const leaked = yield* attempt(() => stuck);
        const rows = yield* Effect.promise(() =>
          pglite.query<{ count: number }>("SELECT count(*)::int AS count FROM stuck_write"),
        );
        yield* Effect.promise(next);
        yield* Effect.promise(() => pglite.close());

        expect(Exit.isFailure(released)).toBe(true);
        expect(Exit.isFailure(leaked)).toBe(true);
        expect(rows.rows[0]?.count).toBe(0);
      }),
    15_000,
  );

  it.scopedLive(
    "bounds nested fixture cleanup when a transaction callback never settles",
    () =>
      Effect.gen(function* () {
        const pglite = new TransactionalTestPGlite();
        yield* Effect.promise(() => pglite.exec("CREATE TABLE nested_stuck_write (id int)"));
        const outer = yield* Effect.promise(() => pglite.beginTestTransaction());
        const inner = yield* Effect.promise(() => pglite.beginTestTransaction());

        const gate = Promise.withResolvers<void>();
        const stuck = pglite.transaction(async (tx) => {
          await gate.promise;
          await tx.query("INSERT INTO nested_stuck_write VALUES (1)");
        });

        const released = yield* attempt(inner);
        yield* Effect.promise(outer);
        const next = yield* Effect.promise(() => pglite.beginTestTransaction());
        gate.resolve();
        const leaked = yield* attempt(() => stuck);
        const rows = yield* Effect.promise(() =>
          pglite.query<{ count: number }>("SELECT count(*)::int AS count FROM nested_stuck_write"),
        );
        yield* Effect.promise(next);
        yield* Effect.promise(() => pglite.close());

        expect(Exit.isFailure(released)).toBe(true);
        expect(Exit.isFailure(leaked)).toBe(true);
        expect(rows.rows[0]?.count).toBe(0);
      }),
    15_000,
  );

  it.effect("provides an empty schema for unseeded layers", () =>
    Effect.gen(function* () {
      const { pglite } = yield* PgliteTestService;

      const result = yield* Effect.promise(() =>
        pglite.query<{ count: number }>(`SELECT count(*)::int AS count FROM "user"`),
      );

      expect(result.rows[0]?.count).toBe(0);
    }).pipe(Effect.provide(UNSEEDED)),
  );
});
