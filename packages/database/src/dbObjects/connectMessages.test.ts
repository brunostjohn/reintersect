import { exec } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { Effect } from "effect";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CONNECT_CAPTURE } from "./connectCapture.ts";
import { CONNECT_MESSAGES } from "./connectMessages.ts";
import { CONNECT_REACTIONS } from "./connectReactions.ts";
import { VECTOR_EXTENSION_SQL } from "./extensions.ts";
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
  ('teamPausedGuest', 'Paused guest', 'x', 'paused-guest', 'org1'),
  ('teamLeftGuest', 'Left guest', 'x', 'left-guest', 'org1'),
  ('teamDoomed', 'Doomed', 'x', 'doomed', 'org1');
INSERT INTO "TeamMember" ("id", "teamId", "memberId", "role") VALUES
  ('tm1', 'teamHost', 'member1', 'owner');
INSERT INTO "TeamConnection" ("id", "status", "updatedAt") VALUES
  ('conn1', 'active', now()),
  ('conn2', 'active', now());
INSERT INTO "TeamConnectionPeer" ("id", "connectionId", "kind", "role", "status", "teamId", "displayName", "updatedAt") VALUES
  ('peerHost', 'conn1', 'reintersect', 'host', 'active', 'teamHost', 'Host', now()),
  ('peerGuest', 'conn1', 'reintersect', 'peer', 'active', 'teamPeer', 'Peer', now()),
  ('peerPausedGuest', 'conn1', 'reintersect', 'peer', 'paused', 'teamPausedGuest', 'Paused guest', now()),
  ('peerLeftGuest', 'conn1', 'reintersect', 'peer', 'disconnected', 'teamLeftGuest', 'Left guest', now()),
  ('peerSlack', 'conn1', 'slack', 'peer', 'paused', NULL, 'Slack', now()),
  ('peerDiscord', 'conn1', 'discord', 'peer', 'active', NULL, 'Discord', now()),
  ('peerGoneSlack', 'conn1', 'slack', 'peer', 'disconnected', NULL, 'Old Slack', now()),
  ('peerDoomed', 'conn2', 'reintersect', 'host', 'active', 'teamDoomed', 'Doomed', now()),
  ('peerDoomedSlack', 'conn2', 'slack', 'peer', 'active', NULL, 'Doomed Slack', now());
INSERT INTO "TeamMessageBoardPost" ("id", "title", "content", "teamId", "updatedAt", "authorId") VALUES
  ('post1', '"t"', '"c"', 'teamHost', now(), 'member1'),
  ('post2', '"t"', '"c"', 'teamHost', now(), 'member1');
`;

const pglite = new PGlite({ extensions: { vector } });

interface ChatMessageOptions {
  readonly id: string;
  readonly teamId?: string;
  readonly postId?: string | null;
}

const insertChatMessage = async ({
  id,
  teamId = "teamHost",
  postId = null,
}: ChatMessageOptions) => {
  await pglite.exec(
    `INSERT INTO "TeamMessageBoardPostComment" ("id", "content", "postId", "teamId", "filing", "updatedAt", "authorId")
     VALUES ('${id}', '"m"', ${postId === null ? "NULL" : `'${postId}'`}, '${teamId}',
       '${postId === null ? "pending" : "explicit"}', now(), 'member1');
     INSERT INTO "CircleStreamEntry" ("id", "teamId", "kind", "messageId")
     VALUES ('entry-${id}', '${teamId}', 'message', '${id}')`,
  );
};

const run = (sql: string) => pglite.exec(sql);

const summary = async () => {
  const result = await pglite.query<{ line: string }>(
    `SELECT "objectKind"::text || ':' || "op"::text || ':' || "sourceRowId" || '/' || "sourceRootId" || '->' || "targetPeerId" AS "line"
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
  await pglite.exec(renderGroup(CONNECT_MESSAGES));
  await pglite.exec(SEED_SQL);
}, 180_000);

afterAll(() => pglite.close());

beforeEach(async () => {
  await run(`DELETE FROM "ConnectDelivery"`);
});

describe("CONNECT_MESSAGES registry", () => {
  it("applies idempotently", async () => {
    const before = await introspect();

    await pglite.exec(renderGroup(CONNECT_MESSAGES));

    expect(await introspect()).toEqual(before);
  });
});

describe("chat message capture", () => {
  it("queues a sent chat message for every live peer, other workspaces included", async () => {
    await insertChatMessage({ id: "msg-sent" });

    expect(await summary()).toEqual([
      "message:insert:msg-sent/msg-sent->peerDiscord",
      "message:insert:msg-sent/msg-sent->peerGuest",
      "message:insert:msg-sent/msg-sent->peerPausedGuest",
      "message:insert:msg-sent/msg-sent->peerSlack",
    ]);
  });

  it("queues every message of a burst for a workspace peer in the order it was sent", async () => {
    await insertChatMessage({ id: "msg-burst-1" });
    await insertChatMessage({ id: "msg-burst-2" });
    await insertChatMessage({ id: "msg-burst-3" });

    const result = await pglite.query<{ sourceRowId: string }>(
      `SELECT "sourceRowId" FROM "ConnectDelivery" WHERE "targetPeerId" = 'peerGuest' ORDER BY "id"`,
    );

    expect(result.rows.map(({ sourceRowId }) => sourceRowId)).toEqual([
      "msg-burst-1",
      "msg-burst-2",
      "msg-burst-3",
    ]);
  });

  it("queues a filed chat message once as a message, beside the ordinary reply", async () => {
    await insertChatMessage({ id: "msg-filed", postId: "post1" });

    expect(await summary()).toEqual([
      "reply:insert:msg-filed/post1->peerDiscord",
      "message:insert:msg-filed/msg-filed->peerDiscord",
      "reply:insert:msg-filed/post1->peerGuest",
      "message:insert:msg-filed/msg-filed->peerGuest",
      "reply:insert:msg-filed/post1->peerPausedGuest",
      "message:insert:msg-filed/msg-filed->peerPausedGuest",
      "reply:insert:msg-filed/post1->peerSlack",
      "message:insert:msg-filed/msg-filed->peerSlack",
    ]);
  });

  it("ignores anchor stream entries and reply rows without a stream entry", async () => {
    await run(
      `INSERT INTO "CircleStreamEntry" ("id", "teamId", "kind", "postId")
       VALUES ('entry-anchor', 'teamHost', 'conversation', 'post2');
       INSERT INTO "TeamMessageBoardPostComment" ("id", "content", "postId", "teamId", "updatedAt", "authorId")
       VALUES ('reply-legacy', '"r"', 'post2', 'teamHost', now(), 'member1')`,
    );
    await run(`DELETE FROM "ConnectDelivery"`);
    await run(
      `UPDATE "TeamMessageBoardPostComment" SET "content" = '"edited"' WHERE "id" = 'reply-legacy'`,
    );

    expect(await summary()).toEqual([
      "reply:update:reply-legacy/post2->peerDiscord",
      "reply:update:reply-legacy/post2->peerGuest",
      "reply:update:reply-legacy/post2->peerPausedGuest",
      "reply:update:reply-legacy/post2->peerSlack",
    ]);
  });

  it("coalesces edits and refiles by a person into one update", async () => {
    await insertChatMessage({ id: "msg-edit" });
    await run(`DELETE FROM "ConnectDelivery"`);
    await run(
      `UPDATE "TeamMessageBoardPostComment" SET "content" = '"one"' WHERE "id" = 'msg-edit';
       UPDATE "TeamMessageBoardPostComment" SET "content" = '"two"' WHERE "id" = 'msg-edit';
       UPDATE "TeamMessageBoardPostComment" SET "postId" = 'post2', "filing" = 'corrected' WHERE "id" = 'msg-edit'`,
    );

    expect(await summary()).toEqual([
      "message:update:msg-edit/msg-edit->peerDiscord",
      "message:update:msg-edit/msg-edit->peerGuest",
      "message:update:msg-edit/msg-edit->peerPausedGuest",
      "message:update:msg-edit/msg-edit->peerSlack",
    ]);
  });

  it("never queues a refile alone for another workspace as a message update", async () => {
    await insertChatMessage({ id: "msg-refiled" });
    await run(`DELETE FROM "ConnectDelivery"`);
    await run(
      `UPDATE "TeamMessageBoardPostComment" SET "postId" = 'post2', "filing" = 'corrected' WHERE "id" = 'msg-refiled'`,
    );

    expect(await summary()).toEqual([
      "message:update:msg-refiled/msg-refiled->peerDiscord",
      "message:update:msg-refiled/msg-refiled->peerSlack",
    ]);
  });

  it("folds an edit into the message's own waiting row and still queues the next message", async () => {
    await insertChatMessage({ id: "msg-live" });
    await run(
      `UPDATE "TeamMessageBoardPostComment" SET "content" = '"typo fixed"' WHERE "id" = 'msg-live'`,
    );
    await insertChatMessage({ id: "msg-next" });

    expect(await summary()).toEqual([
      "message:insert:msg-live/msg-live->peerDiscord",
      "message:insert:msg-next/msg-next->peerDiscord",
      "message:insert:msg-live/msg-live->peerGuest",
      "message:insert:msg-next/msg-next->peerGuest",
      "message:insert:msg-live/msg-live->peerPausedGuest",
      "message:insert:msg-next/msg-next->peerPausedGuest",
      "message:insert:msg-live/msg-live->peerSlack",
      "message:insert:msg-next/msg-next->peerSlack",
    ]);
  });

  it("queues the edit on its own once the message's row is being delivered", async () => {
    await insertChatMessage({ id: "msg-sending" });
    await run(`UPDATE "ConnectDelivery" SET "attemptStartedAt" = now()`);
    await run(
      `UPDATE "TeamMessageBoardPostComment" SET "content" = '"typo fixed"' WHERE "id" = 'msg-sending'`,
    );

    expect(await summary()).toEqual([
      "message:insert:msg-sending/msg-sending->peerDiscord",
      "message:update:msg-sending/msg-sending->peerDiscord",
      "message:insert:msg-sending/msg-sending->peerGuest",
      "message:update:msg-sending/msg-sending->peerGuest",
      "message:insert:msg-sending/msg-sending->peerPausedGuest",
      "message:update:msg-sending/msg-sending->peerPausedGuest",
      "message:insert:msg-sending/msg-sending->peerSlack",
      "message:update:msg-sending/msg-sending->peerSlack",
    ]);
  });

  it("captures nothing when the machine files or unfiles a message", async () => {
    await insertChatMessage({ id: "msg-placed" });
    await run(`DELETE FROM "ConnectDelivery"`);
    await run(
      `UPDATE "TeamMessageBoardPostComment" SET "postId" = 'post1', "filing" = 'machine' WHERE "id" = 'msg-placed';
       UPDATE "TeamMessageBoardPostComment" SET "postId" = NULL, "filing" = 'corrected' WHERE "id" = 'msg-placed'`,
    );

    expect(await summary()).toEqual([]);
  });

  it("queues the delete of an unfiled message, and a filed one only as a reply", async () => {
    await insertChatMessage({ id: "msg-gone" });
    await insertChatMessage({ id: "msg-filed-gone", postId: "post1" });
    await run(`DELETE FROM "ConnectDelivery"`);
    await run(`DELETE FROM "TeamMessageBoardPostComment" WHERE "id" = 'msg-gone'`);
    await run(`DELETE FROM "TeamMessageBoardPostComment" WHERE "id" = 'msg-filed-gone'`);

    expect(await summary()).toEqual([
      "message:delete:msg-gone/msg-gone->peerDiscord",
      "reply:delete:msg-filed-gone/post1->peerDiscord",
      "message:delete:msg-gone/msg-gone->peerGuest",
      "reply:delete:msg-filed-gone/post1->peerGuest",
      "message:delete:msg-gone/msg-gone->peerPausedGuest",
      "reply:delete:msg-filed-gone/post1->peerPausedGuest",
      "message:delete:msg-gone/msg-gone->peerSlack",
      "reply:delete:msg-filed-gone/post1->peerSlack",
    ]);
  });

  it("queues a reaction on an unfiled message rooted at the message", async () => {
    await insertChatMessage({ id: "msg-react" });
    await run(`DELETE FROM "ConnectDelivery"`);
    await run(
      `INSERT INTO "TeamMessageBoardPostCommentReaction" ("id", "updatedAt", "createdByTeamMemberId", "commentId", "emoji")
       VALUES ('reaction-1', now(), 'tm1', 'msg-react', '🎉')`,
    );

    expect(await summary()).toEqual([
      "reaction:insert:reaction-1/msg-react->peerDiscord",
      "reaction:insert:reaction-1/msg-react->peerGuest",
      "reaction:insert:reaction-1/msg-react->peerPausedGuest",
      "reaction:insert:reaction-1/msg-react->peerSlack",
    ]);
  });

  it("skips writes made while a Connect apply is running", async () => {
    await run(
      `BEGIN;
       SELECT set_config('reintersect.connect_apply', 'on', true);
       INSERT INTO "TeamMessageBoardPostComment" ("id", "content", "postId", "teamId", "filing", "updatedAt", "authorId")
       VALUES ('msg-inbound', '"m"', NULL, 'teamHost', 'pending', now(), 'member1');
       INSERT INTO "CircleStreamEntry" ("id", "teamId", "kind", "messageId")
       VALUES ('entry-msg-inbound', 'teamHost', 'message', 'msg-inbound');
       UPDATE "TeamMessageBoardPostComment" SET "content" = '"edited"' WHERE "id" = 'msg-inbound';
       COMMIT;`,
    );

    expect(await summary()).toEqual([]);
  });

  it("treats a message deleted with its circle as a cascade", async () => {
    await insertChatMessage({ id: "msg-doomed", teamId: "teamDoomed" });
    await run(`DELETE FROM "ConnectDelivery"`);
    await run(`DELETE FROM "Team" WHERE "id" = 'teamDoomed'`);

    expect(await summary()).toEqual([]);
  });
});

const insertStagedMessage = ({ id, postId = null }: ChatMessageOptions) =>
  run(
    `INSERT INTO "TeamMessageBoardPostComment" ("id", "content", "postId", "teamId", "filing", "updatedAt", "authorId", "uploadStaged", "stagedUploads")
     VALUES ('${id}', '"m"', ${postId === null ? "NULL" : `'${postId}'`}, 'teamHost',
       '${postId === null ? "pending" : "explicit"}', now(), 'member1', true,
       '[{"localId":"local-1","deviceId":"device-1","kind":"image","fileName":"a.png","mimeType":"image/png","size":10}]')`,
  );

const publishStagedMessage = (id: string) =>
  run(
    `UPDATE "TeamMessageBoardPostComment"
       SET "content" = '"published"', "uploadStaged" = false, "publishedAt" = now(), "stagedUploads" = NULL
       WHERE "id" = '${id}';
     INSERT INTO "CircleStreamEntry" ("id", "teamId", "kind", "messageId")
     VALUES ('entry-${id}', 'teamHost', 'message', '${id}')`,
  );

describe("staged message capture", () => {
  it("queues nothing while a filed message waits for its uploads, then inserts it once it publishes", async () => {
    await insertStagedMessage({ id: "msg-staged-filed", postId: "post1" });

    expect(await summary()).toEqual([]);

    await publishStagedMessage("msg-staged-filed");

    expect(await summary()).toEqual([
      "reply:insert:msg-staged-filed/post1->peerDiscord",
      "message:insert:msg-staged-filed/msg-staged-filed->peerDiscord",
      "reply:insert:msg-staged-filed/post1->peerGuest",
      "message:insert:msg-staged-filed/msg-staged-filed->peerGuest",
      "reply:insert:msg-staged-filed/post1->peerPausedGuest",
      "message:insert:msg-staged-filed/msg-staged-filed->peerPausedGuest",
      "reply:insert:msg-staged-filed/post1->peerSlack",
      "message:insert:msg-staged-filed/msg-staged-filed->peerSlack",
    ]);
  });

  it("queues an unfiled staged message only as a message insert when it publishes", async () => {
    await insertStagedMessage({ id: "msg-staged-loose" });

    expect(await summary()).toEqual([]);

    await publishStagedMessage("msg-staged-loose");

    expect(await summary()).toEqual([
      "message:insert:msg-staged-loose/msg-staged-loose->peerDiscord",
      "message:insert:msg-staged-loose/msg-staged-loose->peerGuest",
      "message:insert:msg-staged-loose/msg-staged-loose->peerPausedGuest",
      "message:insert:msg-staged-loose/msg-staged-loose->peerSlack",
    ]);
  });

  it("queues nothing when a staged message is dropped", async () => {
    await insertStagedMessage({ id: "msg-dropped-filed", postId: "post1" });
    await insertStagedMessage({ id: "msg-dropped-loose" });
    await run(
      `DELETE FROM "TeamMessageBoardPostComment" WHERE "id" IN ('msg-dropped-filed', 'msg-dropped-loose')`,
    );

    expect(await summary()).toEqual([]);
  });

  it("queues edits and deletes of a published message as usual", async () => {
    await insertStagedMessage({ id: "msg-published-edit" });
    await publishStagedMessage("msg-published-edit");
    await run(`DELETE FROM "ConnectDelivery"`);
    await run(
      `UPDATE "TeamMessageBoardPostComment" SET "content" = '"edited"' WHERE "id" = 'msg-published-edit'`,
    );

    expect(await summary()).toEqual([
      "message:update:msg-published-edit/msg-published-edit->peerDiscord",
      "message:update:msg-published-edit/msg-published-edit->peerGuest",
      "message:update:msg-published-edit/msg-published-edit->peerPausedGuest",
      "message:update:msg-published-edit/msg-published-edit->peerSlack",
    ]);

    await run(`DELETE FROM "ConnectDelivery"`);
    await run(`DELETE FROM "TeamMessageBoardPostComment" WHERE "id" = 'msg-published-edit'`);

    expect(await summary()).toEqual([
      "message:delete:msg-published-edit/msg-published-edit->peerDiscord",
      "message:delete:msg-published-edit/msg-published-edit->peerGuest",
      "message:delete:msg-published-edit/msg-published-edit->peerPausedGuest",
      "message:delete:msg-published-edit/msg-published-edit->peerSlack",
    ]);
  });
});
