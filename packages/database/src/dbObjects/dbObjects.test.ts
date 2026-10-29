import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { Effect } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  checkAgainstReference,
  DB_OBJECT_GROUPS,
  type DbObject,
  type DbObjectGroup,
  type DbPublication,
  fingerprintObject,
  introspectAll,
  loadReferenceShapes,
  missingOrStaleMarkers,
  objectsOf,
  readMigrationMarkers,
  renderAll,
  renderObject,
  renderStatements,
} from "./index.ts";
import { expectedShapes, pgliteExecutor } from "./scratch.ts";

const WIDGET_SCHEMA = `
CREATE TABLE "Widget" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  "archivedAt" TIMESTAMP(3)
);
CREATE TABLE "WidgetAudit" ("id" SERIAL PRIMARY KEY, "widgetId" TEXT NOT NULL);
`;

const TEST_PUBLICATION: DbPublication = { name: "test_widgets", tables: ["Widget", "WidgetAudit"] };

const TEST_GROUP: DbObjectGroup = {
  id: "test-widgets",
  functions: [
    {
      name: "test_widget_audit",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: `
        BEGIN
          INSERT INTO "WidgetAudit" ("widgetId") VALUES (NEW."id");
          RETURN NEW;
        END;
      `,
    },
  ],
  triggers: [
    {
      name: "test_widget_audit_insert",
      table: "Widget",
      timing: "AFTER",
      events: ["INSERT"],
      forEach: "ROW",
      functionName: "test_widget_audit",
    },
  ],
  checks: [{ name: "Widget_quantity_check", table: "Widget", expression: `"quantity" >= 0` }],
  partialIndexes: [
    {
      name: "Widget_active_name_key",
      table: "Widget",
      columns: ["name"],
      unique: true,
      where: `"archivedAt" IS NULL`,
    },
  ],
  publications: [TEST_PUBLICATION],
};

const UPDATE_TRIGGER: DbObject = {
  kind: "trigger",
  name: "post_edit",
  table: "TeamMessageBoardPost",
  timing: "AFTER",
  events: ["UPDATE", "DELETE"],
  updateOf: ["title", "content"],
  forEach: "ROW",
  when: `OLD."title" IS DISTINCT FROM NEW."title"`,
  functionName: "capture_post",
};

const liveDatabase = async () => {
  const pglite = await PGlite.create();

  await pglite.exec(WIDGET_SCHEMA);
  await pglite.exec(renderAll([TEST_GROUP]));

  return pglite;
};

const introspect = (pglite: PGlite) => Effect.runPromise(introspectAll(pgliteExecutor(pglite)));

describe("renderStatements", () => {
  it("renders a function with a non-colliding dollar tag", () => {
    const [statement] = renderStatements({
      kind: "function",
      name: "quoted",
      args: "value text",
      returns: "text",
      language: "sql",
      volatility: "IMMUTABLE",
      body: "SELECT '$fn$' || value",
    });

    expect(statement).toBe(
      `CREATE OR REPLACE FUNCTION "quoted"(value text) RETURNS text LANGUAGE sql IMMUTABLE AS $fn1$\nSELECT '$fn$' || value\n$fn1$;`,
    );
  });

  it("renders a trigger with update columns and a WHEN clause", () => {
    expect(renderStatements(UPDATE_TRIGGER)).toEqual([
      `DROP TRIGGER IF EXISTS "post_edit" ON "TeamMessageBoardPost";`,
      `CREATE TRIGGER "post_edit" AFTER UPDATE OF "title", "content" OR DELETE ON "TeamMessageBoardPost" FOR EACH ROW WHEN (OLD."title" IS DISTINCT FROM NEW."title") EXECUTE FUNCTION "capture_post"();`,
    ]);
  });

  it("renders a check constraint", () => {
    expect(renderStatements({ kind: "check", ...TEST_GROUP.checks[0] })).toEqual([
      `ALTER TABLE "Widget" DROP CONSTRAINT IF EXISTS "Widget_quantity_check";`,
      `ALTER TABLE "Widget" ADD CONSTRAINT "Widget_quantity_check" CHECK ("quantity" >= 0);`,
    ]);
  });

  it("renders a partial unique index", () => {
    expect(renderStatements({ kind: "partialIndex", ...TEST_GROUP.partialIndexes[0] })).toEqual([
      `DROP INDEX IF EXISTS "Widget_active_name_key";`,
      `CREATE UNIQUE INDEX "Widget_active_name_key" ON "Widget" ("name") WHERE "archivedAt" IS NULL;`,
    ]);
  });

  it("renders a publication that is created once and then set to the exact table list", () => {
    expect(renderStatements({ kind: "publication", ...TEST_PUBLICATION })).toEqual([
      `DO $fn$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'test_widgets') THEN CREATE PUBLICATION "test_widgets"; END IF; END $fn$;`,
      `ALTER PUBLICATION "test_widgets" SET TABLE "Widget", "WidgetAudit";`,
    ]);
  });

  it("prefixes each object with its marker and orders groups by dependency", () => {
    const rendered = renderAll([TEST_GROUP]);
    const markers = [...rendered.matchAll(/^-- db-object (\S+) sha256:([0-9a-f]{64})$/gm)];

    expect(markers.map(([, name]) => name)).toEqual([
      "test_widget_audit",
      "Widget_quantity_check",
      "Widget_active_name_key",
      "test_widget_audit_insert",
      "test_widgets",
    ]);
    expect(renderObject(UPDATE_TRIGGER).split("\n")[0]).toBe(
      `-- db-object post_edit sha256:${fingerprintObject(UPDATE_TRIGGER)}`,
    );
  });
});

describe("fingerprintObject", () => {
  it("is stable and ignores whitespace in SQL fragments", () => {
    const spaced: DbObject = {
      ...UPDATE_TRIGGER,
      when: `  OLD."title"\n  IS DISTINCT FROM   NEW."title" `,
    };

    expect(fingerprintObject(UPDATE_TRIGGER)).toMatch(/^[0-9a-f]{64}$/);
    expect(fingerprintObject(UPDATE_TRIGGER)).toBe(fingerprintObject({ ...UPDATE_TRIGGER }));
    expect(fingerprintObject(spaced)).toBe(fingerprintObject(UPDATE_TRIGGER));
  });

  it("changes when the definition changes", () => {
    expect(fingerprintObject({ ...UPDATE_TRIGGER, updateOf: ["title"] })).not.toBe(
      fingerprintObject(UPDATE_TRIGGER),
    );
  });
});

describe("migration markers", () => {
  const dir = mkdtempSync(join(tmpdir(), "db-objects-markers-"));
  const [fn] = objectsOf(TEST_GROUP);

  beforeAll(() => {
    mkdirSync(join(dir, "20260101120000_first"));
    mkdirSync(join(dir, "20260102120000_second"));
    writeFileSync(
      join(dir, "20260101120000_first", "migration.sql"),
      `-- db-object test_widget_audit sha256:${"a".repeat(64)}\nSELECT 1;\n-- db-object Widget_quantity_check sha256:${"b".repeat(64)}\n`,
    );
    writeFileSync(
      join(dir, "20260102120000_second", "migration.sql"),
      `-- db-object test_widget_audit sha256:${fingerprintObject(fn)}\n`,
    );
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("keeps the latest marker per object", () => {
    const markers = readMigrationMarkers(dir);

    expect(markers.get("test_widget_audit")).toEqual({
      fingerprint: fingerprintObject(fn),
      migration: "20260102120000_second",
    });
    expect(markers.get("Widget_quantity_check")?.migration).toBe("20260101120000_first");
  });

  it("lists objects whose marker is missing or stale", () => {
    const pending = missingOrStaleMarkers([TEST_GROUP], readMigrationMarkers(dir));

    expect(pending.map(({ name }) => name)).toEqual([
      "Widget_quantity_check",
      "Widget_active_name_key",
      "test_widget_audit_insert",
      "test_widgets",
    ]);
  });

  it("has a current marker for every registered object in the repository migrations", () => {
    const migrationsDir = fileURLToPath(new URL("../../prisma/migrations", import.meta.url));

    expect(
      missingOrStaleMarkers(DB_OBJECT_GROUPS, readMigrationMarkers(migrationsDir)).map(
        ({ name }) => name,
      ),
    ).toEqual([]);
  });
});

describe("checkAgainstReference", () => {
  const findingsFor = async (mutate: (pglite: PGlite) => Promise<unknown>) => {
    const pglite = await liveDatabase();

    try {
      await mutate(pglite);

      const [reference, live] = await Promise.all([
        Effect.runPromise(expectedShapes({ groups: [TEST_GROUP], schemaSql: WIDGET_SCHEMA })),
        introspect(pglite),
      ]);

      return checkAgainstReference({ groups: [TEST_GROUP], reference, live });
    } finally {
      await pglite.close();
    }
  };

  it("applies idempotently, enforces every object, and reports no drift", async () => {
    const findings = await findingsFor(async (pglite) => {
      await pglite.exec(renderAll([TEST_GROUP]));
      await pglite.exec(`INSERT INTO "Widget" VALUES ('w1', 'bolt', 1, NULL)`);
      await pglite.exec(`INSERT INTO "Widget" VALUES ('w2', 'bolt', 1, now())`);

      const audits = await pglite.query<{ count: number }>(
        `SELECT count(*)::int AS "count" FROM "WidgetAudit"`,
      );

      expect(audits.rows[0]?.count).toBe(2);
      await expect(
        pglite.exec(`INSERT INTO "Widget" VALUES ('w3', 'bolt', 1, NULL)`),
      ).rejects.toThrow();
      await expect(
        pglite.exec(`INSERT INTO "Widget" VALUES ('w4', 'nut', -1, NULL)`),
      ).rejects.toThrow();
    });

    expect(findings).toEqual([]);
  }, 60_000);

  it("reports a dropped trigger as missing", async () => {
    const findings = await findingsFor((pglite) =>
      pglite.exec(`DROP TRIGGER "test_widget_audit_insert" ON "Widget"`),
    );

    expect(findings).toEqual([
      { kind: "trigger", name: "test_widget_audit_insert", problem: "missing" },
    ]);
  }, 60_000);

  it("reports a disabled trigger", async () => {
    const findings = await findingsFor((pglite) =>
      pglite.exec(`ALTER TABLE "Widget" DISABLE TRIGGER "test_widget_audit_insert"`),
    );

    expect(findings).toEqual([
      { kind: "trigger", name: "test_widget_audit_insert", problem: "disabled" },
    ]);
  }, 60_000);

  it("reports a changed function body and check expression as stale", async () => {
    const findings = await findingsFor(async (pglite) => {
      await pglite.exec(
        `CREATE OR REPLACE FUNCTION "test_widget_audit"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$`,
      );
      await pglite.exec(
        `ALTER TABLE "Widget" DROP CONSTRAINT "Widget_quantity_check"; ALTER TABLE "Widget" ADD CONSTRAINT "Widget_quantity_check" CHECK ("quantity" > 0)`,
      );
    });

    expect(findings).toEqual([
      { kind: "function", name: "test_widget_audit", problem: "stale" },
      { kind: "check", name: "Widget_quantity_check", problem: "stale" },
    ]);
  }, 60_000);

  it("reports triggers and functions nobody registered", async () => {
    const findings = await findingsFor(async (pglite) => {
      await pglite.exec(
        `CREATE FUNCTION "rogue_noop"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$`,
      );
      await pglite.exec(
        `CREATE TRIGGER "rogue_update" BEFORE UPDATE ON "Widget" FOR EACH ROW EXECUTE FUNCTION "rogue_noop"()`,
      );
    });

    expect(findings).toEqual([
      { kind: "function", name: "rogue_noop", problem: "unregistered" },
      { kind: "trigger", name: "rogue_update", problem: "unregistered" },
    ]);
  }, 60_000);

  it("reports a dropped publication as missing", async () => {
    const findings = await findingsFor((pglite) => pglite.exec(`DROP PUBLICATION "test_widgets"`));

    expect(findings).toEqual([{ kind: "publication", name: "test_widgets", problem: "missing" }]);
  }, 60_000);

  it("reports a publication that lost a table as stale", async () => {
    const findings = await findingsFor((pglite) =>
      pglite.exec(`ALTER PUBLICATION "test_widgets" DROP TABLE "WidgetAudit"`),
    );

    expect(findings).toEqual([{ kind: "publication", name: "test_widgets", problem: "stale" }]);
  }, 60_000);
});

describe("reference.json", () => {
  it("matches the scratch shapes of the registry", async () => {
    const packageDir = fileURLToPath(new URL("../..", import.meta.url));
    const schemaSql = execFileSync(
      "prisma",
      ["migrate", "diff", "--from-empty", "--to-schema", "./prisma", "--script"],
      {
        cwd: packageDir,
        encoding: "utf8",
        maxBuffer: 256 * 1024 * 1024,
        env: {
          ...process.env,
          DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://placeholder:5432/placeholder",
        },
      },
    );
    const [committed, computed] = await Promise.all([
      Effect.runPromise(loadReferenceShapes()),
      Effect.runPromise(expectedShapes({ groups: DB_OBJECT_GROUPS, schemaSql })),
    ]);

    expect(committed).toEqual(computed);
  }, 120_000);
});
