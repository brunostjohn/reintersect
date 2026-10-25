import { exec } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { Effect } from "effect";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CONNECT_CAPTURE } from "./connectCapture.ts";
import { CONNECT_RESOLUTION } from "./connectResolution.ts";
import { VECTOR_EXTENSION_SQL } from "./extensions.ts";
import { fingerprintObject, objectsOf } from "./fingerprint.ts";
import { introspectAll } from "./introspect.ts";
import { renderGroup } from "./render.ts";

const execAsync = promisify(exec);

const PACKAGE_DIR = fileURLToPath(new URL("../..", import.meta.url));

const SEED_SQL = `
INSERT INTO "user" ("id", "name", "email", "emailVerified", "updatedAt")
  VALUES ('user1', 'Ada', 'ada@example.com', true, now());
INSERT INTO "organization" ("id", "name", "updatedAt") VALUES ('org1', 'Org', now());
INSERT INTO "member" ("id", "organizationId", "userId", "role", "updatedAt")
  VALUES ('member1', 'org1', 'user1', 'owner', now());
INSERT INTO "Actor" ("id", "kind", "memberId") VALUES ('member1', 'member', 'member1');
INSERT INTO "Team" ("id", "name", "emoji", "slug", "orgId") VALUES
  ('teamHost', 'Host', 'x', 'host', 'org1'),
  ('teamPeer', 'Peer', 'x', 'peer', 'org1'),
  ('teamLonely', 'Lonely', 'x', 'lonely', 'org1');
INSERT INTO "TeamConnection" ("id", "status", "updatedAt") VALUES ('conn1', 'active', now());
INSERT INTO "TeamConnectionPeer" ("id", "connectionId", "kind", "role", "status", "teamId", "displayName", "updatedAt") VALUES
  ('peerHost', 'conn1', 'reintersect', 'host', 'active', 'teamHost', 'Host', now()),
  ('peerGuest', 'conn1', 'reintersect', 'peer', 'active', 'teamPeer', 'Peer', now()),
  ('peerSlack', 'conn1', 'slack', 'peer', 'paused', NULL, 'Slack', now()),
  ('peerSlackGone', 'conn1', 'slack', 'peer', 'disconnected', NULL, 'Old Slack', now());
`;

interface DeliveryRow {
  readonly sourcePeerId: string;
  readonly sourceRootId: string;
}

const pglite = new PGlite({ extensions: { vector } });

const insertPostSql = (id: string, teamId = "teamHost") =>
  `INSERT INTO "TeamMessageBoardPost" ("id", "title", "content", "teamId", "updatedAt", "authorId")
   VALUES ('${id}', '"t"', '"c"', '${teamId}', now(), 'member1')`;

const insertDecisionSql = (postId: string, decisionId: string) =>
  `INSERT INTO "TeamMessageBoardPostDecisionRun" ("id", "postId", "status", "updatedAt")
   VALUES ('${decisionId}-run', '${postId}', 'published', now());
   INSERT INTO "TeamMessageBoardPostDecision" ("id", "postId", "sourceRunId", "titleText", "document", "summaryText")
   VALUES ('${decisionId}', '${postId}', '${decisionId}-run', 'Ship it', '"d"', 'Ready.')`;

const resolveSql = (postId: string, decisionId: string | null) =>
  `UPDATE "TeamMessageBoardPost" SET "currentDecisionId" = ${
    decisionId === null ? "NULL" : `'${decisionId}'`
  } WHERE "id" = '${postId}'`;

const clearDeliveries = () => pglite.exec(`DELETE FROM "ConnectDelivery"`);

const decidedPost = async (postId: string, decisionIds: ReadonlyArray<string>, teamId?: string) => {
  await pglite.exec(
    [
      insertPostSql(postId, teamId),
      ...decisionIds.map((decisionId) => insertDecisionSql(postId, decisionId)),
    ].join(";\n"),
  );
  await clearDeliveries();
};

const claimDeliveries = () =>
  pglite.exec(`UPDATE "ConnectDelivery" SET "attemptStartedAt" = now(), "attempts" = 1`);

const deliveries = async () => {
  const result = await pglite.query<DeliveryRow>(
    `SELECT "sourcePeerId", "sourceRootId" FROM "ConnectDelivery" ORDER BY "targetPeerId", "id"`,
  );

  return result.rows;
};

const summary = async () => {
  const result = await pglite.query<{ line: string }>(
    `SELECT "objectKind"::text || ':' || "op"::text || ':' || "sourceRowId" || '->' || "targetPeerId" AS "line"
     FROM "ConnectDelivery" ORDER BY "targetPeerId", "id"`,
  );

  return result.rows.map(({ line }) => line);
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
  await pglite.exec(renderGroup(CONNECT_CAPTURE));
  await pglite.exec(renderGroup(CONNECT_RESOLUTION));
  await pglite.exec(SEED_SQL);
}, 180_000);

afterAll(() => pglite.close());

beforeEach(async () => {
  await clearDeliveries();
});

describe("CONNECT_RESOLUTION registry", () => {
  it("fingerprints and renders stably", () => {
    expect(objectsOf(CONNECT_RESOLUTION).map(fingerprintObject)).toEqual(
      objectsOf(CONNECT_RESOLUTION).map(fingerprintObject),
    );
    expect(renderGroup(CONNECT_RESOLUTION)).toBe(renderGroup(CONNECT_RESOLUTION));
  });

  it("applies idempotently", async () => {
    const before = await introspect();

    await pglite.exec(renderGroup(CONNECT_RESOLUTION));

    const after = await introspect();

    expect(after).toEqual(before);
    expect(after.triggers.map(({ name }) => name)).toEqual(
      expect.arrayContaining(CONNECT_RESOLUTION.triggers.map(({ name }) => name)),
    );
    expect(after.triggers.every(({ enabled }) => enabled === "O")).toBe(true);
  });
});

describe("resolution capture", () => {
  it("enqueues one update for every live Slack target when the host resolves", async () => {
    await decidedPost("post-resolve", ["decision-resolve"]);
    await pglite.exec(resolveSql("post-resolve", "decision-resolve"));

    const rows = await deliveries();

    expect(await summary()).toEqual(["decision:update:post-resolve->peerSlack"]);
    expect(rows).toEqual([{ sourcePeerId: "peerHost", sourceRootId: "post-resolve" }]);
  });

  it("enqueues a reopen and a new decision like a first resolution", async () => {
    await decidedPost("post-change", ["decision-first", "decision-second"]);
    await pglite.exec(resolveSql("post-change", "decision-first"));
    await claimDeliveries();
    await pglite.exec(resolveSql("post-change", "decision-second"));
    await claimDeliveries();
    await pglite.exec(resolveSql("post-change", null));

    expect(await summary()).toEqual([
      "decision:update:post-change->peerSlack",
      "decision:update:post-change->peerSlack",
      "decision:update:post-change->peerSlack",
    ]);
  });

  it("coalesces changes into the row still waiting for the lane", async () => {
    await decidedPost("post-coalesce", ["decision-coalesce"]);
    await pglite.exec(resolveSql("post-coalesce", "decision-coalesce"));
    await pglite.exec(resolveSql("post-coalesce", null));
    await pglite.exec(resolveSql("post-coalesce", "decision-coalesce"));

    expect(await summary()).toEqual(["decision:update:post-coalesce->peerSlack"]);
  });

  it("ignores updates that leave the current decision alone", async () => {
    await decidedPost("post-title", ["decision-title"]);
    await pglite.exec(resolveSql("post-title", "decision-title"));
    await clearDeliveries();
    await pglite.exec(
      `UPDATE "TeamMessageBoardPost" SET "currentDecisionId" = 'decision-title', "commentCount" = 3
       WHERE "id" = 'post-title'`,
    );

    expect(await summary()).toEqual([]);
  });

  it("enqueues nothing when a peer workspace resolves its own copy", async () => {
    await decidedPost("post-guest", ["decision-guest"], "teamPeer");
    await pglite.exec(resolveSql("post-guest", "decision-guest"));

    expect(await summary()).toEqual([]);
  });

  it("enqueues nothing for a circle without a connection", async () => {
    await decidedPost("post-lonely", ["decision-lonely"], "teamLonely");
    await pglite.exec(resolveSql("post-lonely", "decision-lonely"));

    expect(await summary()).toEqual([]);
  });

  it("skips capture inside an apply transaction", async () => {
    await decidedPost("post-applied", ["decision-applied"]);
    await pglite.transaction(async (tx) => {
      await tx.query("SELECT set_config('reintersect.connect_apply', 'on', true)");
      await tx.query(resolveSql("post-applied", "decision-applied"));
    });

    expect(await summary()).toEqual([]);
  });

  it("enqueues only the conversation delete when a resolved conversation goes", async () => {
    await decidedPost("post-cascade", ["decision-cascade"]);
    await pglite.exec(resolveSql("post-cascade", "decision-cascade"));
    await clearDeliveries();
    await pglite.exec(`DELETE FROM "TeamMessageBoardPost" WHERE "id" = 'post-cascade'`);

    expect(await summary()).toEqual([
      "post:delete:post-cascade->peerGuest",
      "post:delete:post-cascade->peerSlack",
    ]);
  });
});
