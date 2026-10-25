import { execFileSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { VECTOR_EXTENSION_SQL } from "./extensions.ts";
import { MODEL_AUTH_SHAPE } from "./modelAuthShape.ts";
import { renderGroup } from "./render.ts";

const SEED = `
INSERT INTO "organization" ("id", "name", "updatedAt") VALUES ('org1', 'Org', now());
INSERT INTO "user" ("id", "name", "email", "emailVerified", "updatedAt")
  VALUES ('user1', 'User', 'user1@example.com', true, now());
INSERT INTO "member" ("id", "organizationId", "userId", "role", "updatedAt")
  VALUES ('mem1', 'org1', 'user1', 'owner', now());
INSERT INTO "ThirdPartyModelAuth" ("id", "organizationId", "providerAccountId", "updatedAt")
  VALUES ('auth1', 'org1', 'acct1', now()), ('auth2', 'org1', 'acct2', now());
`;

const schemaSql = () =>
  execFileSync(
    "prisma",
    ["migrate", "diff", "--from-empty", "--to-schema", "./prisma", "--script"],
    {
      cwd: fileURLToPath(new URL("../..", import.meta.url)),
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
      env: {
        ...process.env,
        DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://placeholder:5432/placeholder",
      },
    },
  );

const insertAuth = (pglite: PGlite, values: string) =>
  pglite.exec(
    `INSERT INTO "ThirdPartyModelAuth" ("id", "userId", "organizationId", "providerAccountId", "updatedAt") VALUES ${values}`,
  );

const insertShare = (pglite: PGlite, values: string) =>
  pglite.exec(
    `INSERT INTO "WorkspaceModelShare" ("organizationId", "authId", "sharedByMemberId", "reservePercent", "updatedAt") VALUES ${values}`,
  );

describe("model auth shape objects", () => {
  const pglite = new PGlite({ extensions: { vector } });

  beforeAll(async () => {
    await pglite.exec(`${VECTOR_EXTENSION_SQL}\n${schemaSql()}`);
    await pglite.exec(renderGroup(MODEL_AUTH_SHAPE));
    await pglite.exec(SEED);
  }, 120_000);

  afterAll(() => pglite.close());

  it("applies the group idempotently", async () => {
    await pglite.exec(renderGroup(MODEL_AUTH_SHAPE));
    await pglite.exec(renderGroup(MODEL_AUTH_SHAPE));

    const checks = await pglite.query<{ count: number }>(
      `SELECT count(*)::int AS "count" FROM pg_constraint WHERE conname IN ('ThirdPartyModelAuth_owner_check', 'WorkspaceModelShare_reservePercent_check')`,
    );

    expect(checks.rows[0]?.count).toBe(2);
  });

  it("gives every model account exactly one owner", async () => {
    await insertAuth(pglite, `('personal1', 'user1', NULL, 'acct3', now())`);

    await expect(insertAuth(pglite, `('both1', 'user1', 'org1', 'acct4', now())`)).rejects.toThrow(
      /ThirdPartyModelAuth_owner_check/,
    );
    await expect(insertAuth(pglite, `('none1', NULL, NULL, 'acct5', now())`)).rejects.toThrow(
      /ThirdPartyModelAuth_owner_check/,
    );
  });

  it("accepts only the offered reserve percentages", async () => {
    await insertShare(pglite, `('org1', 'auth1', 'mem1', 75, now())`);

    await expect(insertShare(pglite, `('org1', 'auth2', 'mem1', 40, now())`)).rejects.toThrow(
      /WorkspaceModelShare_reservePercent_check/,
    );
  });
});
