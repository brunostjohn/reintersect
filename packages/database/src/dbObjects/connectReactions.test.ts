import { exec } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { Effect } from "effect";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CONNECT_CAPTURE } from "./connectCapture.ts";
import { CONNECT_REACTIONS } from "./connectReactions.ts";
import { VECTOR_EXTENSION_SQL } from "./extensions.ts";
import { fingerprintObject, objectsOf } from "./fingerprint.ts";
import { introspectAll } from "./introspect.ts";
import { renderGroup } from "./render.ts";

const execAsync = promisify(exec);

const PACKAGE_DIR = fileURLToPath(new URL("../..", import.meta.url));

const SEED_SQL = `
INSERT INTO "user" ("id", "name", "email", "emailVerified", "updatedAt")
  VALUES ('user1', 'Ada', 'ada@example.com', true, now()), ('user2', 'Bob', 'bob@example.com', true, now());
INSERT INTO "organization" ("id", "name", "updatedAt") VALUES ('org1', 'Org', now());
INSERT INTO "member" ("id", "organizationId", "userId", "role", "updatedAt")
  VALUES ('member1', 'org1', 'user1', 'owner', now()), ('member2', 'org1', 'user2', 'member', now());
INSERT INTO "Actor" ("id", "kind", "memberId") VALUES ('member1', 'member', 'member1'), ('member2', 'member', 'member2');
INSERT INTO "Team" ("id", "name", "emoji", "slug", "orgId") VALUES
  ('teamHost', 'Host', 'x', 'host', 'org1'),
  ('teamPeer', 'Peer', 'x', 'peer', 'org1'),
  ('teamLonely', 'Lonely', 'x', 'lonely', 'org1');
INSERT INTO "TeamMember" ("id", "teamId", "memberId", "role") VALUES
  ('tm1', 'teamHost', 'member1', 'owner'),
  ('tm2', 'teamHost', 'member2', 'member'),
  ('tmLonely', 'teamLonely', 'member1', 'owner');
INSERT INTO "TeamConnection" ("id", "status", "updatedAt") VALUES ('conn1', 'active', now());
INSERT INTO "TeamConnectionPeer" ("id", "connectionId", "kind", "role", "status", "teamId", "displayName", "updatedAt") VALUES
  ('peerHost', 'conn1', 'reintersect', 'host', 'active', 'teamHost', 'Host', now()),
  ('peerGuest', 'conn1', 'reintersect', 'peer', 'active', 'teamPeer', 'Peer', now()),
  ('peerSlack', 'conn1', 'slack', 'peer', 'paused', NULL, 'Slack', now());
`;

interface DeliveryRow {
  readonly sourcePeerId: string;
  readonly objectKind: string;
  readonly sourceRootId: string;
}

interface ReactionOptions {
  readonly id: string;
  readonly teamMemberId?: string | null;
  readonly actorId?: string | null;
}

const pglite = new PGlite({ extensions: { vector } });

const sqlValue = (value: string | null) => (value === null ? "NULL" : `'${value}'`);

const insertPostSql = (id: string, teamId = "teamHost") =>
  `INSERT INTO "TeamMessageBoardPost" ("id", "title", "content", "teamId", "updatedAt", "authorId")
   VALUES ('${id}', '"t"', '"c"', '${teamId}', now(), 'member1')`;

const insertReplySql = (id: string, postId: string) =>
  `INSERT INTO "TeamMessageBoardPostComment" ("id", "content", "postId", "updatedAt", "authorId")
   VALUES ('${id}', '"r"', '${postId}', now(), 'member1')`;

const reactOnPostSql = (
  postId: string,
  { id, teamMemberId = "tm1", actorId = null }: ReactionOptions,
) =>
  `INSERT INTO "TeamMessageBoardPostReaction" ("id", "updatedAt", "createdByTeamMemberId", "actorId", "postId", "emoji")
   VALUES ('${id}', now(), ${sqlValue(teamMemberId)}, ${sqlValue(actorId)}, '${postId}', '👍')`;

const reactOnReplySql = (
  commentId: string,
  { id, teamMemberId = "tm1", actorId = null }: ReactionOptions,
) =>
  `INSERT INTO "TeamMessageBoardPostCommentReaction" ("id", "updatedAt", "createdByTeamMemberId", "actorId", "commentId", "emoji")
   VALUES ('${id}', now(), ${sqlValue(teamMemberId)}, ${sqlValue(actorId)}, '${commentId}', '🎉')`;

const clearDeliveries = () => pglite.exec(`DELETE FROM "ConnectDelivery"`);

const deliveries = async () => {
  const result = await pglite.query<DeliveryRow>(
    `SELECT "sourcePeerId", "objectKind"::text AS "objectKind", "sourceRootId"
     FROM "ConnectDelivery" ORDER BY "targetPeerId", "id"`,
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
  await pglite.exec(renderGroup(CONNECT_REACTIONS));
  await pglite.exec(SEED_SQL);
}, 180_000);

afterAll(() => pglite.close());

beforeEach(async () => {
  await clearDeliveries();
});

describe("CONNECT_REACTIONS registry", () => {
  it("fingerprints and renders stably", () => {
    expect(objectsOf(CONNECT_REACTIONS).map(fingerprintObject)).toEqual(
      objectsOf(CONNECT_REACTIONS).map(fingerprintObject),
    );
    expect(renderGroup(CONNECT_REACTIONS)).toBe(renderGroup(CONNECT_REACTIONS));
  });

  it("applies idempotently", async () => {
    const before = await introspect();

    await pglite.exec(renderGroup(CONNECT_REACTIONS));

    const after = await introspect();

    expect(after).toEqual(before);
    expect(after.triggers.map(({ name }) => name)).toEqual(
      expect.arrayContaining(CONNECT_REACTIONS.triggers.map(({ name }) => name)),
    );
    expect(after.triggers.every(({ enabled }) => enabled === "O")).toBe(true);
  });
});

describe("reaction capture", () => {
  it("enqueues a reaction on a conversation to every live target, rooted at it", async () => {
    await pglite.exec(insertPostSql("post-react"));
    await clearDeliveries();
    await pglite.exec(reactOnPostSql("post-react", { id: "reaction-post" }));

    const rows = await deliveries();

    expect(await summary()).toEqual([
      "reaction:insert:reaction-post->peerGuest",
      "reaction:insert:reaction-post->peerSlack",
    ]);
    expect(
      rows.every((row) => row.sourcePeerId === "peerHost" && row.sourceRootId === "post-react"),
    ).toBe(true);
  });

  it("roots a reaction on a reply at the reply's conversation", async () => {
    await pglite.exec(insertPostSql("post-reply-react"));
    await pglite.exec(insertReplySql("reply-react", "post-reply-react"));
    await clearDeliveries();
    await pglite.exec(reactOnReplySql("reply-react", { id: "reaction-reply" }));

    const rows = await deliveries();

    expect(await summary()).toEqual([
      "reaction:insert:reaction-reply->peerGuest",
      "reaction:insert:reaction-reply->peerSlack",
    ]);
    expect(rows.every((row) => row.sourceRootId === "post-reply-react")).toBe(true);
  });

  it("enqueues an explicit removal", async () => {
    await pglite.exec(insertPostSql("post-unreact"));
    await pglite.exec(insertReplySql("reply-unreact", "post-unreact"));
    await pglite.exec(reactOnPostSql("post-unreact", { id: "unreact-post" }));
    await pglite.exec(reactOnReplySql("reply-unreact", { id: "unreact-reply" }));
    await clearDeliveries();
    await pglite.exec(`DELETE FROM "TeamMessageBoardPostReaction" WHERE "id" = 'unreact-post'`);
    await pglite.exec(
      `DELETE FROM "TeamMessageBoardPostCommentReaction" WHERE "id" = 'unreact-reply'`,
    );

    expect(await summary()).toEqual([
      "reaction:delete:unreact-post->peerGuest",
      "reaction:delete:unreact-reply->peerGuest",
      "reaction:delete:unreact-post->peerSlack",
      "reaction:delete:unreact-reply->peerSlack",
    ]);
  });

  it("enqueues nothing for a circle without a connection", async () => {
    await pglite.exec(insertPostSql("post-lonely", "teamLonely"));
    await pglite.exec(
      reactOnPostSql("post-lonely", { id: "reaction-lonely", teamMemberId: "tmLonely" }),
    );

    expect(await summary()).toEqual([]);
  });

  it("skips capture inside an apply transaction", async () => {
    await pglite.exec(insertPostSql("post-applied"));
    await clearDeliveries();
    await pglite.transaction(async (tx) => {
      await tx.query("SELECT set_config('reintersect.connect_apply', 'on', true)");
      await tx.query(reactOnPostSql("post-applied", { id: "reaction-applied" }));
      await tx.query(`DELETE FROM "TeamMessageBoardPostReaction" WHERE "id" = 'reaction-applied'`);
    });

    expect(await summary()).toEqual([]);
  });
});

describe("reaction cascades", () => {
  it("enqueues only the conversation delete when reactions go with it", async () => {
    await pglite.exec(insertPostSql("post-cascade"));
    await pglite.exec(insertReplySql("reply-cascade", "post-cascade"));
    await pglite.exec(reactOnPostSql("post-cascade", { id: "cascade-post" }));
    await pglite.exec(reactOnReplySql("reply-cascade", { id: "cascade-reply" }));
    await clearDeliveries();
    await pglite.exec(`DELETE FROM "TeamMessageBoardPost" WHERE "id" = 'post-cascade'`);

    const remaining = await pglite.query(
      `SELECT "id" FROM "TeamMessageBoardPostReaction" WHERE "id" = 'cascade-post'
       UNION ALL SELECT "id" FROM "TeamMessageBoardPostCommentReaction" WHERE "id" = 'cascade-reply'`,
    );

    expect(remaining.rows).toEqual([]);
    expect(await summary()).toEqual([
      "post:delete:post-cascade->peerGuest",
      "post:delete:post-cascade->peerSlack",
    ]);
  });

  it("enqueues only the reply delete when its reactions go with it", async () => {
    await pglite.exec(insertPostSql("post-reply-cascade"));
    await pglite.exec(insertReplySql("reply-gone", "post-reply-cascade"));
    await pglite.exec(reactOnReplySql("reply-gone", { id: "reaction-reply-gone" }));
    await clearDeliveries();
    await pglite.exec(`DELETE FROM "TeamMessageBoardPostComment" WHERE "id" = 'reply-gone'`);

    expect(await summary()).toEqual([
      "reply:delete:reply-gone->peerGuest",
      "reply:delete:reply-gone->peerSlack",
    ]);
  });

  it("enqueues nothing when a circle membership goes and takes its reactions", async () => {
    await pglite.exec(insertPostSql("post-membership"));
    await pglite.exec(
      reactOnPostSql("post-membership", { id: "reaction-membership", teamMemberId: "tm2" }),
    );
    await clearDeliveries();
    await pglite.exec(`DELETE FROM "TeamMember" WHERE "id" = 'tm2'`);

    const remaining = await pglite.query(
      `SELECT "id" FROM "TeamMessageBoardPostReaction" WHERE "id" = 'reaction-membership'`,
    );

    expect(remaining.rows).toEqual([]);
    expect(await summary()).toEqual([]);
  });

  it("enqueues nothing when an actor goes and takes its reactions", async () => {
    await pglite.exec(
      `INSERT INTO "Actor" ("id", "kind", "displayName") VALUES ('agent1', 'agent', 'Agent')`,
    );
    await pglite.exec(insertPostSql("post-agent"));
    await pglite.exec(
      reactOnPostSql("post-agent", { id: "reaction-agent", teamMemberId: null, actorId: "agent1" }),
    );
    await clearDeliveries();
    await pglite.exec(`DELETE FROM "Actor" WHERE "id" = 'agent1'`);

    expect(await summary()).toEqual([]);
  });
});
