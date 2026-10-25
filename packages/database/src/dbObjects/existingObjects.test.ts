import { execFileSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ACTOR_SHAPE } from "./actorShape.ts";
import { AGENT_MEMORY_INDEXES } from "./agentMemoryIndexes.ts";
import { VECTOR_EXTENSION_SQL } from "./extensions.ts";
import { renderGroup } from "./render.ts";

const SEED = `
INSERT INTO "organization" ("id", "name", "updatedAt") VALUES ('org1', 'Org', now());
INSERT INTO "user" ("id", "name", "email", "emailVerified", "updatedAt")
  VALUES ('user1', 'User', 'user1@example.com', true, now()), ('user2', 'Other', 'user2@example.com', true, now());
INSERT INTO "member" ("id", "organizationId", "userId", "role", "updatedAt")
  VALUES ('mem1', 'org1', 'user1', 'owner', now()), ('mem2', 'org1', 'user2', 'member', now());
INSERT INTO "Team" ("id", "name", "emoji", "slug", "orgId") VALUES ('team1', 'Team', 'T', 'team', 'org1');
INSERT INTO "AppStream" ("id", "teamId", "name", "updatedAt") VALUES ('stream1', 'team1', 'Stream', now());
INSERT INTO "TeamConnection" ("id", "updatedAt") VALUES ('conn1', now());
INSERT INTO "TeamConnectionPeer" ("id", "connectionId", "kind", "role", "displayName", "updatedAt")
  VALUES ('peer1', 'conn1', 'slack', 'peer', 'Peer', now());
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

const insertActor = (pglite: PGlite, values: string) =>
  pglite.exec(
    `INSERT INTO "Actor" ("id", "kind", "memberId", "appStreamId", "personaKey", "displayName", "sourcePeerId", "externalUserId") VALUES ${values}`,
  );

const insertMemory = (pglite: PGlite, values: string) =>
  pglite.exec(
    `INSERT INTO "AgentMemory" ("id", "organizationId", "scopeKind", "scopeKey", "kind", "text", "contentHash", "updatedAt", "supersededAt", "forgottenAt") VALUES ${values}`,
  );

describe("existing hand-written objects", () => {
  const pglite = new PGlite({ extensions: { vector } });

  beforeAll(async () => {
    await pglite.exec(VECTOR_EXTENSION_SQL);
    await pglite.exec(schemaSql());
    await pglite.exec(renderGroup(ACTOR_SHAPE));
    await pglite.exec(renderGroup(AGENT_MEMORY_INDEXES));
    await pglite.exec(SEED);
  }, 120_000);

  afterAll(() => pglite.close());

  it("applies each group idempotently", async () => {
    await pglite.exec(renderGroup(ACTOR_SHAPE));
    await pglite.exec(renderGroup(ACTOR_SHAPE));
    await pglite.exec(renderGroup(AGENT_MEMORY_INDEXES));
    await pglite.exec(renderGroup(AGENT_MEMORY_INDEXES));

    const checks = await pglite.query<{ count: number }>(
      `SELECT count(*)::int AS "count" FROM pg_constraint WHERE conname = 'Actor_shape_check'`,
    );
    const indexes = await pglite.query<{ count: number }>(
      `SELECT count(*)::int AS "count" FROM pg_indexes WHERE indexname = 'AgentMemory_current_scope_content_key'`,
    );

    expect(checks.rows[0]?.count).toBe(1);
    expect(indexes.rows[0]?.count).toBe(1);
  });

  it("accepts every valid actor shape", async () => {
    await insertActor(pglite, `('mem1', 'member', 'mem1', NULL, NULL, NULL, NULL, NULL)`);
    await insertActor(pglite, `('app1', 'app', NULL, 'stream1', 'bot', NULL, NULL, NULL)`);
    await insertActor(pglite, `('imp1', 'imported', NULL, NULL, NULL, 'Imported', NULL, NULL)`);
    await insertActor(pglite, `('ext1', 'external', NULL, NULL, NULL, 'Ext', 'peer1', 'U1')`);

    const actors = await pglite.query<{ id: string }>(`SELECT "id" FROM "Actor" ORDER BY "id"`);

    expect(actors.rows.map(({ id }) => id)).toEqual(["app1", "ext1", "imp1", "mem1"]);
  });

  it("rejects a member actor whose id differs from its member", async () => {
    await expect(
      insertActor(pglite, `('other', 'member', 'mem2', NULL, NULL, NULL, NULL, NULL)`),
    ).rejects.toThrow(/Actor_shape_check/);
  });

  it("rejects an external actor without a source peer", async () => {
    await expect(
      insertActor(pglite, `('ext2', 'external', NULL, NULL, NULL, 'Ext', NULL, 'U2')`),
    ).rejects.toThrow(/Actor_shape_check/);
  });

  it("enforces content uniqueness only among current memories", async () => {
    await insertMemory(
      pglite,
      `('m1', 'org1', 'workspace', 'ws', 'knowledge', 'fact', 'h1', now(), NULL, NULL)`,
    );
    await insertMemory(
      pglite,
      `('m2', 'org1', 'workspace', 'ws', 'knowledge', 'fact', 'h1', now(), now(), NULL),
       ('m3', 'org1', 'workspace', 'ws', 'knowledge', 'fact', 'h1', now(), NULL, now())`,
    );

    await expect(
      insertMemory(
        pglite,
        `('m4', 'org1', 'workspace', 'ws', 'knowledge', 'fact', 'h1', now(), NULL, NULL)`,
      ),
    ).rejects.toThrow(/AgentMemory_current_scope_content_key/);
  });
});
