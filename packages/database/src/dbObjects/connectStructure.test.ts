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
import { CONNECT_STRUCTURE } from "./connectStructure.ts";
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
  ('teamGuest', 'Guest', 'x', 'guest', 'org1'),
  ('teamPausedGuest', 'Paused guest', 'x', 'paused-guest', 'org1'),
  ('teamLeftGuest', 'Left guest', 'x', 'left-guest', 'org1');
INSERT INTO "TeamConnection" ("id", "status", "updatedAt") VALUES ('conn1', 'active', now());
INSERT INTO "TeamConnectionPeer" ("id", "connectionId", "kind", "role", "status", "teamId", "displayName", "updatedAt") VALUES
  ('peerHost', 'conn1', 'reintersect', 'host', 'active', 'teamHost', 'Host', now()),
  ('peerGuest', 'conn1', 'reintersect', 'peer', 'active', 'teamGuest', 'Guest', now()),
  ('peerPausedGuest', 'conn1', 'reintersect', 'peer', 'paused', 'teamPausedGuest', 'Paused guest', now()),
  ('peerLeftGuest', 'conn1', 'reintersect', 'peer', 'disconnected', 'teamLeftGuest', 'Left guest', now()),
  ('peerSlack', 'conn1', 'slack', 'peer', 'active', NULL, 'Slack', now());
INSERT INTO "TeamMessageBoardPost" ("id", "title", "content", "teamId", "updatedAt", "authorId") VALUES
  ('hostPost', '"t"', '"c"', 'teamHost', now(), 'member1'),
  ('hostOther', '"t"', '"c"', 'teamHost', now(), 'member1'),
  ('guestPost', '"t"', '"c"', 'teamGuest', now(), 'member1'),
  ('guestOther', '"t"', '"c"', 'teamGuest', now(), 'member1');
INSERT INTO "ConversationCard" ("id", "teamId", "titleText", "updatedAt") VALUES
  ('hostPost', 'teamHost', 'Launch', now()),
  ('hostOther', 'teamHost', 'Pricing', now()),
  ('guestPost', 'teamGuest', 'Launch', now()),
  ('guestOther', 'teamGuest', 'Pricing', now());
`;

const pglite = new PGlite({ extensions: { vector } });

const run = (sql: string) => pglite.exec(sql);

const insertChatMessage = (id: string, teamId: string) =>
  run(
    `INSERT INTO "TeamMessageBoardPostComment" ("id", "content", "postId", "teamId", "filing", "updatedAt", "authorId")
     VALUES ('${id}', '"m"', NULL, '${teamId}', 'pending', now(), 'member1');
     INSERT INTO "CircleStreamEntry" ("id", "teamId", "kind", "messageId")
     VALUES ('entry-${id}', '${teamId}', 'message', '${id}')`,
  );

const structureRows = async () => {
  const result = await pglite.query<{ line: string }>(
    `SELECT "objectKind"::text || ':' || "op"::text || ':' || "sourceRowId" || ':' || "sourcePeerId" || '->' || "targetPeerId" AS "line"
     FROM "ConnectDelivery"
     WHERE "objectKind" IN ('card', 'filing', 'circleStatus')
     ORDER BY "targetPeerId", "id"`,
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
  await pglite.exec(renderGroup(CONNECT_STRUCTURE));
  await pglite.exec(SEED_SQL);
}, 180_000);

afterAll(() => pglite.close());

beforeEach(async () => {
  await run(`DELETE FROM "ConnectDelivery"`);
  await run(`UPDATE "Team" SET "kind" = 'chat'`);
});

describe("CONNECT_STRUCTURE registry", () => {
  it("applies idempotently", async () => {
    const before = await introspect();

    await pglite.exec(renderGroup(CONNECT_STRUCTURE));

    expect(await introspect()).toEqual(before);
  });
});

describe("structure capture on the host", () => {
  it("queues every filing change for each live workspace peer, never a chat channel", async () => {
    await insertChatMessage("hostFiled", "teamHost");
    await run(`DELETE FROM "ConnectDelivery"`);
    await run(
      `UPDATE "TeamMessageBoardPostComment" SET "postId" = 'hostPost', "filing" = 'machine' WHERE "id" = 'hostFiled'`,
    );

    expect(await structureRows()).toEqual([
      "filing:update:hostFiled:peerHost->peerGuest",
      "filing:update:hostFiled:peerHost->peerPausedGuest",
    ]);
  });

  it("folds a burst of filing changes into one waiting row per peer", async () => {
    await insertChatMessage("hostMoved", "teamHost");
    await run(`DELETE FROM "ConnectDelivery"`);
    await run(
      `UPDATE "TeamMessageBoardPostComment" SET "postId" = 'hostPost', "filing" = 'machine' WHERE "id" = 'hostMoved';
       UPDATE "TeamMessageBoardPostComment" SET "postId" = 'hostOther' WHERE "id" = 'hostMoved';
       UPDATE "TeamMessageBoardPostComment" SET "postId" = NULL, "filing" = 'corrected' WHERE "id" = 'hostMoved'`,
    );

    expect(await structureRows()).toEqual([
      "filing:update:hostMoved:peerHost->peerGuest",
      "filing:update:hostMoved:peerHost->peerPausedGuest",
    ]);
  });

  it("queues card writes, status history, merges and circle statuses", async () => {
    await run(
      `UPDATE "ConversationCard" SET "whereStands" = 'Agreed on Thursday' WHERE "id" = 'hostPost';
       INSERT INTO "ConversationStatusChange" ("id", "teamId", "postId", "toPhase", "source", "evidenceAt")
       VALUES ('change1', 'teamHost', 'hostPost', 'agreed', 'machine', now());
       UPDATE "TeamMessageBoardPost" SET "mergedIntoPostId" = 'hostPost' WHERE "id" = 'hostOther';
       INSERT INTO "CircleStatus" ("id", "teamId", "phase", "label", "updatedAt")
       VALUES ('status1', 'teamHost', 'doing', 'In review', now())`,
    );

    expect(await structureRows()).toEqual([
      "card:update:hostPost:peerHost->peerGuest",
      "card:update:hostOther:peerHost->peerGuest",
      "circleStatus:update:status1:peerHost->peerGuest",
      "card:update:hostPost:peerHost->peerPausedGuest",
      "card:update:hostOther:peerHost->peerPausedGuest",
      "circleStatus:update:status1:peerHost->peerPausedGuest",
    ]);
  });

  it("stays quiet in a posts-only circle", async () => {
    await run(`UPDATE "Team" SET "kind" = 'posts' WHERE "id" = 'teamHost'`);
    await run(`UPDATE "ConversationCard" SET "whereStands" = 'Quiet' WHERE "id" = 'hostPost'`);

    expect(await structureRows()).toEqual([]);
  });

  it("never captures a write made by a Connect apply", async () => {
    await run(
      `BEGIN;
       SELECT set_config('reintersect.connect_apply', 'on', true);
       UPDATE "ConversationCard" SET "whereStands" = 'Mirrored' WHERE "id" = 'hostPost';
       INSERT INTO "CircleStatus" ("id", "teamId", "phase", "label", "updatedAt")
       VALUES ('status-mirrored', 'teamHost', 'doing', 'Mirrored', now());
       COMMIT;`,
    );

    expect(await structureRows()).toEqual([]);
  });
});

describe("structure capture on a guest", () => {
  it("sends only a person's refile to the host", async () => {
    await insertChatMessage("guestFiled", "teamGuest");
    await run(`DELETE FROM "ConnectDelivery"`);
    await run(
      `UPDATE "TeamMessageBoardPostComment" SET "postId" = 'guestPost', "filing" = 'machine' WHERE "id" = 'guestFiled'`,
    );

    expect(await structureRows()).toEqual([]);

    await run(
      `UPDATE "TeamMessageBoardPostComment" SET "postId" = 'guestOther', "filing" = 'corrected' WHERE "id" = 'guestFiled'`,
    );

    expect(await structureRows()).toEqual(["filing:update:guestFiled:peerGuest->peerHost"]);
  });

  it("sends a rename, a status a person set and a merge to the host, and nothing a machine wrote", async () => {
    await run(
      `UPDATE "ConversationCard" SET "whereStands" = 'Machine line' WHERE "id" = 'guestPost'`,
    );

    expect(await structureRows()).toEqual([]);

    await run(
      `UPDATE "ConversationCard" SET "titleText" = 'Launch email', "titleSource" = 'person' WHERE "id" = 'guestPost';
       UPDATE "ConversationCard" SET "phase" = 'doing', "phaseSource" = 'person', "phaseChangedAt" = now() + interval '1 minute' WHERE "id" = 'guestOther'`,
    );
    await run(`DELETE FROM "ConnectDelivery" WHERE "sourceRowId" = 'guestOther'`);
    await run(
      `UPDATE "TeamMessageBoardPost" SET "mergedIntoPostId" = 'guestPost' WHERE "id" = 'guestOther'`,
    );

    expect(await structureRows()).toEqual([
      "card:update:guestPost:peerGuest->peerHost",
      "card:update:guestOther:peerGuest->peerHost",
    ]);
  });

  it("sends a status set by a person to the host", async () => {
    await run(
      `UPDATE "ConversationCard" SET "phase" = 'doing', "phaseSource" = 'person', "phaseChangedAt" = now() + interval '2 minutes' WHERE "id" = 'guestOther'`,
    );

    expect(await structureRows()).toEqual(["card:update:guestOther:peerGuest->peerHost"]);
  });

  it("sends a circle status a person added or renamed to the host", async () => {
    await run(
      `INSERT INTO "CircleStatus" ("id", "teamId", "phase", "label", "updatedAt")
       VALUES ('guestStatus', 'teamGuest', 'waiting', 'Blocked', now())`,
    );

    expect(await structureRows()).toEqual(["circleStatus:update:guestStatus:peerGuest->peerHost"]);
  });
});
