import { exec } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { Effect } from "effect";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { VECTOR_EXTENSION_SQL } from "./extensions.ts";
import { introspectAll } from "./introspect.ts";
import { REFERENCE_OCCURRENCE_LATEST } from "./referenceOccurrenceLatest.ts";
import { renderGroup } from "./render.ts";

const execAsync = promisify(exec);

const PACKAGE_DIR = fileURLToPath(new URL("../..", import.meta.url));

const FIXTURE_SQL = `
INSERT INTO "organization" ("id", "name", "updatedAt") VALUES ('org1', 'Org', now());
INSERT INTO "Team" ("id", "name", "emoji", "slug", "orgId") VALUES
  ('launch', 'Launch', 'rocket', 'launch', 'org1'),
  ('pricing', 'Pricing', 'tag', 'pricing', 'org1');
INSERT INTO "ConnectorResource" ("id", "organizationId", "provider", "externalRef", "url", "title", "description", "details", "updatedAt") VALUES
  ('brief', 'org1', 'Web', 'web:brief', 'https://example.com/brief', 'Brief', '', '{}', now()),
  ('deck', 'org1', 'Web', 'web:deck', 'https://example.com/deck', 'Deck', '', '{}', now()),
  ('trials', 'org1', 'Web', 'web:trials', 'https://example.com/trials', 'Trials', '', '{}', now());
`;

interface ShareOptions {
  readonly id: string;
  readonly ref: string;
  readonly team: string | null;
  readonly minutes: number;
}

const pglite = new PGlite({ extensions: { vector } });

const run = (sql: string, params: ReadonlyArray<unknown> = []) => pglite.query(sql, [...params]);

const share = ({ id, ref, team, minutes }: ShareOptions) =>
  run(
    `INSERT INTO "ReferenceOccurrence"
      ("id", "organizationId", "provider", "externalRef", "sourceKind", "sourceId", "teamId", "form", "position", "createdAt", "updatedAt")
    VALUES ($1, 'org1', 'Web', $2, 'reply', $1, $3, 'link', 0, timestamp '2026-10-12 09:00' + make_interval(mins => $4), now())`,
    [id, ref, team, minutes],
  );

const latest = async () => {
  const result = await pglite.query<{ id: string }>(
    `SELECT "id" FROM "ReferenceOccurrence" WHERE "latestInCircle" ORDER BY "id"`,
  );

  return result.rows.map(({ id }) => id);
};

const introspect = () =>
  Effect.runPromise(
    introspectAll(async (sql) => (await pglite.query<Record<string, unknown>>(sql)).rows),
  );

beforeAll(async () => {
  const { stdout: schemaSql } = await execAsync(
    "prisma migrate diff --from-empty --to-schema ./prisma --script",
    {
      cwd: PACKAGE_DIR,
      maxBuffer: 64 * 1024 * 1024,
      env: {
        ...process.env,
        DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://placeholder:5432/placeholder",
      },
    },
  );

  await pglite.waitReady;
  await pglite.exec(VECTOR_EXTENSION_SQL);
  await pglite.exec(schemaSql);
  await pglite.exec(renderGroup(REFERENCE_OCCURRENCE_LATEST));
  await pglite.exec(FIXTURE_SQL);
}, 180_000);

afterAll(() => pglite.close());

beforeEach(async () => {
  await pglite.exec(`DELETE FROM "ReferenceOccurrence"`);
});

describe("REFERENCE_OCCURRENCE_LATEST registry", () => {
  it("applies idempotently", async () => {
    const before = await introspect();

    await pglite.exec(renderGroup(REFERENCE_OCCURRENCE_LATEST));

    expect(await introspect()).toEqual(before);
  });
});

describe("latest share of a link in a circle", () => {
  it("marks the first share, then moves the mark to a newer one", async () => {
    await share({ id: "a", ref: "web:brief", team: "launch", minutes: 1 });

    expect(await latest()).toEqual(["a"]);

    await share({ id: "b", ref: "web:brief", team: "launch", minutes: 2 });

    expect(await latest()).toEqual(["b"]);
  });

  it("keeps the mark when an older share is backfilled", async () => {
    await share({ id: "b", ref: "web:brief", team: "launch", minutes: 2 });
    await share({ id: "a", ref: "web:brief", team: "launch", minutes: 1 });

    expect(await latest()).toEqual(["b"]);
  });

  it("marks one share per link per circle", async () => {
    await share({ id: "a", ref: "web:brief", team: "launch", minutes: 1 });
    await share({ id: "b", ref: "web:deck", team: "launch", minutes: 2 });
    await share({ id: "c", ref: "web:brief", team: "pricing", minutes: 3 });
    await share({ id: "d", ref: "web:brief", team: null, minutes: 4 });

    expect(await latest()).toEqual(["a", "b", "c"]);
  });

  it("breaks a tie on the time with the id, the way the list pages", async () => {
    await share({ id: "a", ref: "web:brief", team: "launch", minutes: 1 });
    await share({ id: "b", ref: "web:brief", team: "launch", minutes: 1 });

    expect(await latest()).toEqual(["b"]);
  });

  it("promotes the previous share when the latest is deleted", async () => {
    await share({ id: "a", ref: "web:brief", team: "launch", minutes: 1 });
    await share({ id: "b", ref: "web:brief", team: "launch", minutes: 2 });
    await share({ id: "c", ref: "web:brief", team: "launch", minutes: 3 });
    await run(`DELETE FROM "ReferenceOccurrence" WHERE "id" = 'c'`);

    expect(await latest()).toEqual(["b"]);

    await run(`DELETE FROM "ReferenceOccurrence" WHERE "id" = 'a'`);

    expect(await latest()).toEqual(["b"]);

    await run(`DELETE FROM "ReferenceOccurrence" WHERE "id" = 'b'`);

    expect(await latest()).toEqual([]);
  });

  it("follows a share whose link is renamed to its canonical form", async () => {
    await share({ id: "a", ref: "web:brief", team: "launch", minutes: 1 });
    await share({ id: "b", ref: "web:brief", team: "launch", minutes: 2 });
    await share({ id: "c", ref: "web:trials", team: "launch", minutes: 3 });
    await run(`UPDATE "ReferenceOccurrence" SET "externalRef" = 'web:trials' WHERE "id" = 'b'`);

    expect(await latest()).toEqual(["a", "c"]);

    await run(
      `UPDATE "ReferenceOccurrence" SET "createdAt" = timestamp '2026-10-12 10:00' WHERE "id" = 'b'`,
    );

    expect(await latest()).toEqual(["a", "b"]);
  });

  it("drops the mark from a share that leaves the circle and promotes the one before it", async () => {
    await share({ id: "a", ref: "web:brief", team: "launch", minutes: 1 });
    await share({ id: "b", ref: "web:brief", team: "launch", minutes: 2 });
    await run(`UPDATE "ReferenceOccurrence" SET "teamId" = NULL WHERE "id" = 'b'`);

    expect(await latest()).toEqual(["a"]);
  });

  it("leaves the mark alone when an unrelated column changes", async () => {
    await share({ id: "a", ref: "web:brief", team: "launch", minutes: 1 });
    await run(`UPDATE "ReferenceOccurrence" SET "latestInCircle" = false WHERE "id" = 'a'`);
    await run(`UPDATE "ReferenceOccurrence" SET "position" = 2 WHERE "id" = 'a'`);

    expect(await latest()).toEqual([]);
  });

  it("refreshes a whole circle at once and counts what it fixed", async () => {
    await share({ id: "a", ref: "web:brief", team: "launch", minutes: 1 });
    await share({ id: "b", ref: "web:brief", team: "launch", minutes: 2 });
    await share({ id: "c", ref: "web:deck", team: "launch", minutes: 3 });
    await run(`UPDATE "ReferenceOccurrence" SET "latestInCircle" = NOT "latestInCircle"`);

    const fixed = await pglite.query<{ fixed: number }>(
      `SELECT reference_occurrence_refresh_latest('launch', NULL) AS "fixed"`,
    );

    expect(fixed.rows[0]?.fixed).toBe(3);
    expect(await latest()).toEqual(["b", "c"]);
  });
});
