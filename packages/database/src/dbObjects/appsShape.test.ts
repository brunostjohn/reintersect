import { execFileSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ACTOR_SHAPE } from "./actorShape.ts";
import { APPS_SHAPE } from "./appsShape.ts";
import { VECTOR_EXTENSION_SQL } from "./extensions.ts";
import { renderGroup } from "./render.ts";

const SEED = `
INSERT INTO "organization" ("id", "name", "updatedAt") VALUES ('org1', 'Org', now()), ('org2', 'Other', now());
INSERT INTO "user" ("id", "name", "email", "emailVerified", "updatedAt")
  VALUES ('user1', 'User', 'user1@example.com', true, now()), ('user2', 'Other', 'user2@example.com', true, now());
INSERT INTO "member" ("id", "organizationId", "userId", "role", "updatedAt")
  VALUES ('mem1', 'org1', 'user1', 'owner', now()), ('mem2', 'org1', 'user2', 'member', now());
INSERT INTO "Team" ("id", "name", "emoji", "slug", "orgId") VALUES ('team1', 'Team', 'T', 'team', 'org1');
INSERT INTO "App" ("id", "slug", "name", "organizationId", "clientId", "updatedAt")
  VALUES ('app1', 'ship', 'Ship', 'org1', 'client1', now());
INSERT INTO "AppVersion" ("id", "appId", "number", "manifest", "manifestHash", "accessDigest", "createdVia")
  VALUES ('ver1', 'app1', 1, '{}', 'h1', 'd1', 'Member'), ('ver2', 'app1', 2, '{}', 'h2', 'd2', 'Member');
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

const insertInstall = (pglite: PGlite, values: string) =>
  pglite.exec(
    `INSERT INTO "AppInstall" ("id", "appId", "organizationId", "kind", "memberId", "versionId", "status", "updatedAt") VALUES ${values}`,
  );

const insertBlock = (pglite: PGlite, values: string) =>
  pglite.exec(
    `INSERT INTO "IntegrationBlock" ("id", "appId", "installId", "organizationId", "teamId", "postId", "commentId", "messageId", "blockType", "tree", "treeText", "summary", "insertSource", "updatedAt") VALUES ${values}`,
  );

describe("apps shape objects", () => {
  const pglite = new PGlite({ extensions: { vector } });

  beforeAll(async () => {
    await pglite.exec(VECTOR_EXTENSION_SQL);
    await pglite.exec(schemaSql());
    await pglite.exec(renderGroup(ACTOR_SHAPE));
    await pglite.exec(renderGroup(APPS_SHAPE));
    await pglite.exec(SEED);
  }, 120_000);

  afterAll(() => pglite.close());

  it("applies the group idempotently", async () => {
    await pglite.exec(renderGroup(APPS_SHAPE));
    await pglite.exec(renderGroup(APPS_SHAPE));

    const indexes = await pglite.query<{ count: number }>(
      `SELECT count(*)::int AS "count" FROM pg_indexes WHERE indexname = 'AppInstall_live_workspace_key'`,
    );

    expect(indexes.rows[0]?.count).toBe(1);
  });

  it("keeps one live workspace install per app and workspace", async () => {
    await insertInstall(
      pglite,
      `('ins1', 'app1', 'org1', 'Workspace', NULL, 'ver1', 'Active', now())`,
    );

    await expect(
      insertInstall(pglite, `('ins2', 'app1', 'org1', 'Workspace', NULL, 'ver1', 'Active', now())`),
    ).rejects.toThrow(/AppInstall_live_workspace_key/);
  });

  it("frees the workspace slot once the install is revoked", async () => {
    await insertInstall(
      pglite,
      `('ins3', 'app1', 'org2', 'Workspace', NULL, 'ver1', 'Revoked', now())`,
    );
    await insertInstall(
      pglite,
      `('ins4', 'app1', 'org2', 'Workspace', NULL, 'ver1', 'Active', now())`,
    );

    const installs = await pglite.query<{ id: string }>(
      `SELECT "id" FROM "AppInstall" WHERE "organizationId" = 'org2' ORDER BY "id"`,
    );

    expect(installs.rows.map(({ id }) => id)).toEqual(["ins3", "ins4"]);
  });

  it("keeps one live dev install per member", async () => {
    await insertInstall(
      pglite,
      `('dev1', 'app1', 'org1', 'DevMember', 'mem1', 'ver1', 'Active', now())`,
    );
    await insertInstall(
      pglite,
      `('dev2', 'app1', 'org1', 'DevMember', 'mem2', 'ver1', 'Active', now())`,
    );

    await expect(
      insertInstall(
        pglite,
        `('dev3', 'app1', 'org1', 'DevMember', 'mem1', 'ver2', 'Active', now())`,
      ),
    ).rejects.toThrow(/AppInstall_live_dev_member_key/);
  });

  it("rejects an install whose member does not match its kind", async () => {
    await expect(
      insertInstall(
        pglite,
        `('bad1', 'app1', 'org2', 'Workspace', 'mem1', 'ver1', 'Revoked', now())`,
      ),
    ).rejects.toThrow(/AppInstall_kind_check/);
    await expect(
      insertInstall(
        pglite,
        `('bad2', 'app1', 'org2', 'DevMember', NULL, 'ver1', 'Revoked', now())`,
      ),
    ).rejects.toThrow(/AppInstall_kind_check/);
  });

  it("allows one published version per app", async () => {
    await pglite.exec(`UPDATE "AppVersion" SET "status" = 'Published' WHERE "id" = 'ver1'`);

    await expect(
      pglite.exec(`UPDATE "AppVersion" SET "status" = 'Published' WHERE "id" = 'ver2'`),
    ).rejects.toThrow(/AppVersion_published_key/);
  });

  it("accepts an app install actor and rejects one that mixes personas", async () => {
    await pglite.exec(
      `INSERT INTO "Actor" ("id", "kind", "appInstallId") VALUES ('actor1', 'app', 'ins1')`,
    );

    await expect(
      pglite.exec(
        `INSERT INTO "Actor" ("id", "kind", "appInstallId", "personaKey") VALUES ('actor2', 'app', 'ins4', 'bot')`,
      ),
    ).rejects.toThrow(/Actor_shape_check/);
    await expect(
      pglite.exec(
        `INSERT INTO "Actor" ("id", "kind", "appInstallId", "displayName") VALUES ('actor3', 'imported', 'ins4', 'Ship')`,
      ),
    ).rejects.toThrow(/Actor_shape_check/);
  });

  it("keeps a block on one host family", async () => {
    await insertBlock(
      pglite,
      `('block1', 'app1', 'ins1', 'org1', 'team1', NULL, NULL, NULL, 'deploy', '{}', '', 'Deploy', 'Api', now())`,
    );

    await expect(
      insertBlock(
        pglite,
        `('block2', 'app1', 'ins1', 'org1', NULL, 'post1', NULL, NULL, 'deploy', '{}', '', 'Deploy', 'Api', now())`,
      ),
    ).rejects.toThrow(/IntegrationBlock_host_check/);
    await expect(
      insertBlock(
        pglite,
        `('block3', 'app1', 'ins1', 'org1', 'team1', NULL, NULL, 'message1', 'deploy', '{}', '', 'Deploy', 'Api', now())`,
      ),
    ).rejects.toThrow(/IntegrationBlock_host_check/);
  });
});
