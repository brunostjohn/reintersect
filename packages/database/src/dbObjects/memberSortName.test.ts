import { exec } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { Effect } from "effect";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { VECTOR_EXTENSION_SQL } from "./extensions.ts";
import { introspectAll } from "./introspect.ts";
import { MEMBER_SORT_NAME } from "./memberSortName.ts";
import { renderGroup } from "./render.ts";

const execAsync = promisify(exec);

const PACKAGE_DIR = fileURLToPath(new URL("../..", import.meta.url));

const ORGANIZATIONS_SQL = `
INSERT INTO "organization" ("id", "name", "updatedAt") VALUES ('org1', 'Org', now()), ('org2', 'Other', now());
`;

const USERS_SQL = `
DELETE FROM "member";
DELETE FROM "user";
INSERT INTO "user" ("id", "name", "firstName", "lastName", "email", "emailVerified", "updatedAt") VALUES
  ('ada', '  Ada   Lovelace ', 'Ada', 'Lovelace', 'ada@example.com', true, now()),
  ('grace', '', '  Grace ', ' Hopper', 'grace@example.com', true, now()),
  ('nobody', ' ', NULL, NULL, 'nobody@example.com', true, now());
`;

const pglite = new PGlite({ extensions: { vector } });

const run = (sql: string) => pglite.exec(sql);

const sortNameOf = async (args: ReadonlyArray<string | null>) => {
  const result = await pglite.query<{ sortName: string }>(
    `SELECT member_sort_name($1, $2, $3) AS "sortName"`,
    [...args],
  );

  return result.rows[0]?.sortName;
};

const memberSortNames = async () => {
  const result = await pglite.query<{ id: string; sortName: string }>(
    `SELECT "id", "sortName" FROM "member" ORDER BY "id"`,
  );

  return result.rows.map(({ id, sortName }) => [id, sortName]);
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
  await pglite.exec(renderGroup(MEMBER_SORT_NAME));
  await pglite.exec(ORGANIZATIONS_SQL);
}, 180_000);

afterAll(() => pglite.close());

beforeEach(async () => {
  await run(USERS_SQL);
});

describe("MEMBER_SORT_NAME registry", () => {
  it("applies idempotently", async () => {
    const before = await introspect();

    await pglite.exec(renderGroup(MEMBER_SORT_NAME));

    expect(await introspect()).toEqual(before);
  });
});

describe("member_sort_name", () => {
  it.each([
    ["prefers the account name", ["  Ada   Lovelace ", "Someone", "Else"], "ada lovelace"],
    ["collapses tabs and newlines", ["Ada\tLove\nlace", null, null], "ada love lace"],
    ["falls back to first and last name", ["", "  Grace ", " Hopper"], "grace hopper"],
    ["keeps a lone first name", [null, "Grace", null], "grace"],
    ["keeps a lone last name", ["  ", " ", "Hopper"], "hopper"],
    ["names an unnamed person like the app does", [" ", null, ""], "unknown member"],
  ] as const)("%s", async (_label, args, expected) => {
    expect(await sortNameOf(args)).toBe(expected);
  });
});

describe("member sort name triggers", () => {
  it("fills the sort name when a member joins", async () => {
    await run(
      `INSERT INTO "member" ("id", "organizationId", "userId", "role", "sortName", "updatedAt") VALUES
        ('m-ada', 'org1', 'ada', 'member', 'ignored', now()),
        ('m-grace', 'org1', 'grace', 'member', '', now()),
        ('m-nobody', 'org1', 'nobody', 'member', '', now())`,
    );

    expect(await memberSortNames()).toEqual([
      ["m-ada", "ada lovelace"],
      ["m-grace", "grace hopper"],
      ["m-nobody", "unknown member"],
    ]);
  });

  it("follows a renamed person into every workspace they belong to", async () => {
    await run(
      `INSERT INTO "member" ("id", "organizationId", "userId", "role", "updatedAt") VALUES
        ('m-grace-1', 'org1', 'grace', 'member', now()),
        ('m-grace-2', 'org2', 'grace', 'member', now()),
        ('m-ada', 'org1', 'ada', 'member', now())`,
    );
    await run(
      `UPDATE "user" SET "firstName" = 'Amazing', "lastName" = 'Grace' WHERE "id" = 'grace'`,
    );

    expect(await memberSortNames()).toEqual([
      ["m-ada", "ada lovelace"],
      ["m-grace-1", "amazing grace"],
      ["m-grace-2", "amazing grace"],
    ]);

    await run(`UPDATE "user" SET "name" = 'Rear Admiral Hopper' WHERE "id" = 'grace'`);

    expect(await memberSortNames()).toEqual([
      ["m-ada", "ada lovelace"],
      ["m-grace-1", "rear admiral hopper"],
      ["m-grace-2", "rear admiral hopper"],
    ]);
  });

  it("leaves members alone when nothing about the name changes", async () => {
    await run(
      `INSERT INTO "member" ("id", "organizationId", "userId", "role", "updatedAt") VALUES
        ('m-ada', 'org1', 'ada', 'member', now())`,
    );
    await run(`UPDATE "member" SET "sortName" = '' WHERE "id" = 'm-ada'`);
    await run(`UPDATE "user" SET "email" = 'lovelace@example.com' WHERE "id" = 'ada'`);
    await run(`UPDATE "member" SET "subtitle" = 'Analyst' WHERE "id" = 'm-ada'`);

    expect(await memberSortNames()).toEqual([["m-ada", ""]]);
  });
});
