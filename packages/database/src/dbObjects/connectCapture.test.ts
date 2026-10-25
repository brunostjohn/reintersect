import { exec } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { Effect } from "effect";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CONNECT_CAPTURE } from "./connectCapture.ts";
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
INSERT INTO "TeamConnection" ("id", "status", "updatedAt") VALUES ('conn1', 'active', now());
INSERT INTO "TeamConnectionPeer" ("id", "connectionId", "kind", "role", "status", "teamId", "displayName", "updatedAt") VALUES
  ('peerHost', 'conn1', 'reintersect', 'host', 'active', 'teamHost', 'Host', now()),
  ('peerGuest', 'conn1', 'reintersect', 'peer', 'active', 'teamPeer', 'Peer', now()),
  ('peerSlack', 'conn1', 'slack', 'peer', 'paused', NULL, 'Slack', now());
`;

interface DeliveryRow {
  readonly sourcePeerId: string;
  readonly targetPeerId: string;
  readonly objectKind: string;
  readonly op: string;
  readonly sourceRowId: string;
  readonly sourceRootId: string;
}

interface InsertPostOptions {
  readonly id: string;
  readonly teamId: string;
  readonly authorId?: string;
}

interface InsertReplyOptions {
  readonly id: string;
  readonly postId: string;
  readonly authorId?: string;
}

interface InsertCallOptions {
  readonly id: string;
  readonly postId: string;
  readonly teamId?: string;
  readonly createdById?: string;
}

interface InsertParticipantOptions {
  readonly id: string;
  readonly callId: string;
}

const pglite = new PGlite({ extensions: { vector } });

const insertPostSql = ({ id, teamId, authorId = "member1" }: InsertPostOptions) =>
  `INSERT INTO "TeamMessageBoardPost" ("id", "title", "content", "teamId", "updatedAt", "authorId")
   VALUES ('${id}', '"t"', '"c"', '${teamId}', now(), '${authorId}')`;

const insertReplySql = ({ id, postId, authorId = "member1" }: InsertReplyOptions) =>
  `INSERT INTO "TeamMessageBoardPostComment" ("id", "content", "postId", "updatedAt", "authorId")
   VALUES ('${id}', '"r"', '${postId}', now(), '${authorId}')`;

const insertCallSql = ({
  id,
  postId,
  teamId = "teamHost",
  createdById = "member1",
}: InsertCallOptions) =>
  `INSERT INTO "Call" ("id", "organizationId", "teamId", "postId", "createdById", "shareToken", "roomName", "updatedAt")
   VALUES ('${id}', 'org1', '${teamId}', '${postId}', '${createdById}', 'share-${id}', 'room-${id}', now())`;

const insertParticipantSql = ({ id, callId }: InsertParticipantOptions) =>
  `INSERT INTO "CallParticipant" ("id", "callId", "kind", "identity", "memberId")
   VALUES ('${id}', '${callId}', 'member', 'member:member1', 'member1')`;

const clearDeliveries = () => pglite.exec(`DELETE FROM "ConnectDelivery"`);

const claimDeliveries = () =>
  pglite.exec(`UPDATE "ConnectDelivery" SET "attemptStartedAt" = now() WHERE "state" = 'pending'`);

const updateCall = (id: string, assignments: string) =>
  pglite.exec(`UPDATE "Call" SET ${assignments} WHERE "id" = '${id}'`);

const seedCall = async (id: string) => {
  await pglite.exec(insertPostSql({ id: `post-${id}`, teamId: "teamHost" }));
  await pglite.exec(insertCallSql({ id, postId: `post-${id}` }));
  await clearDeliveries();
};

const deliveries = async () => {
  const result = await pglite.query<DeliveryRow>(
    `SELECT "sourcePeerId", "targetPeerId", "objectKind"::text AS "objectKind", "op"::text AS "op",
       "sourceRowId", "sourceRootId"
     FROM "ConnectDelivery" ORDER BY "targetPeerId", "id"`,
  );

  return result.rows;
};

const summary = async () =>
  (await deliveries()).map(
    ({ objectKind, op, sourceRowId, targetPeerId }) =>
      `${objectKind}:${op}:${sourceRowId}->${targetPeerId}`,
  );

const setPeerStatus = (id: string, status: string) =>
  pglite.query(`UPDATE "TeamConnectionPeer" SET "status" = $1 WHERE "id" = $2`, [status, id]);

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
  await pglite.exec(SEED_SQL);
}, 180_000);

afterAll(() => pglite.close());

beforeEach(async () => {
  await pglite.exec(`DELETE FROM "ConnectDelivery"`);
});

describe("CONNECT_CAPTURE registry", () => {
  it("fingerprints and renders stably", () => {
    const objects = objectsOf(CONNECT_CAPTURE);

    expect(objects.map(fingerprintObject)).toEqual(
      objectsOf(CONNECT_CAPTURE).map(fingerprintObject),
    );
    expect(renderGroup(CONNECT_CAPTURE)).toBe(renderGroup(CONNECT_CAPTURE));
  });

  it("applies idempotently", async () => {
    const before = await introspect();

    await pglite.exec(renderGroup(CONNECT_CAPTURE));

    const after = await introspect();

    expect(after).toEqual(before);
    expect(after.triggers.map(({ name }) => name)).toEqual(
      expect.arrayContaining(CONNECT_CAPTURE.triggers.map(({ name }) => name)),
    );
    expect(after.triggers.every(({ enabled }) => enabled === "O")).toBe(true);
  });
});

describe("post capture", () => {
  it("enqueues one delivery per active or paused target peer", async () => {
    await pglite.exec(insertPostSql({ id: "post-insert", teamId: "teamHost" }));

    const rows = await deliveries();

    expect(rows.map(({ targetPeerId }) => targetPeerId)).toEqual(["peerGuest", "peerSlack"]);
    expect(
      rows.every(
        (row) =>
          row.sourcePeerId === "peerHost" &&
          row.objectKind === "post" &&
          row.op === "insert" &&
          row.sourceRowId === "post-insert" &&
          row.sourceRootId === "post-insert",
      ),
    ).toBe(true);
  });

  it("enqueues nothing for a team without a peer", async () => {
    await pglite.exec(insertPostSql({ id: "post-lonely", teamId: "teamLonely" }));

    expect(await deliveries()).toEqual([]);
  });

  it("enqueues an update only when title or content changes", async () => {
    await pglite.exec(insertPostSql({ id: "post-update", teamId: "teamHost" }));
    await pglite.exec(`DELETE FROM "ConnectDelivery"`);
    await pglite.exec(
      `UPDATE "TeamMessageBoardPost" SET "commentCount" = 5, "aiGeneratedSummary" = 's' WHERE "id" = 'post-update'`,
    );
    await pglite.exec(
      `UPDATE "TeamMessageBoardPost" SET "content" = '"c"' WHERE "id" = 'post-update'`,
    );

    expect(await summary()).toEqual([]);

    await pglite.exec(
      `UPDATE "TeamMessageBoardPost" SET "content" = '"changed"' WHERE "id" = 'post-update'`,
    );

    expect(await summary()).toEqual([
      "post:update:post-update->peerGuest",
      "post:update:post-update->peerSlack",
    ]);
  });
});

describe("reply capture", () => {
  it("enqueues inserts and content updates rooted at the post", async () => {
    await pglite.exec(insertPostSql({ id: "post-replies", teamId: "teamHost" }));
    await pglite.exec(`DELETE FROM "ConnectDelivery"`);
    await pglite.exec(insertReplySql({ id: "reply-1", postId: "post-replies" }));

    const inserted = await deliveries();

    expect(
      inserted.map(({ objectKind, op, sourceRootId }) => [objectKind, op, sourceRootId]),
    ).toEqual([
      ["reply", "insert", "post-replies"],
      ["reply", "insert", "post-replies"],
    ]);

    await pglite.exec(`DELETE FROM "ConnectDelivery"`);
    await pglite.exec(
      `UPDATE "TeamMessageBoardPostComment" SET "content" = '"edited"' WHERE "id" = 'reply-1'`,
    );

    expect(await summary()).toEqual([
      "reply:update:reply-1->peerGuest",
      "reply:update:reply-1->peerSlack",
    ]);
  });
});

describe("delete capture", () => {
  it("enqueues an explicit reply delete", async () => {
    await pglite.exec(insertPostSql({ id: "post-reply-delete", teamId: "teamHost" }));
    await pglite.exec(insertReplySql({ id: "reply-delete", postId: "post-reply-delete" }));
    await pglite.exec(`DELETE FROM "ConnectDelivery"`);
    await pglite.exec(`DELETE FROM "TeamMessageBoardPostComment" WHERE "id" = 'reply-delete'`);

    expect(await summary()).toEqual([
      "reply:delete:reply-delete->peerGuest",
      "reply:delete:reply-delete->peerSlack",
    ]);
  });

  it("enqueues a post delete but never its cascaded replies", async () => {
    await pglite.exec(insertPostSql({ id: "post-delete", teamId: "teamHost" }));
    await pglite.exec(insertReplySql({ id: "reply-cascade-1", postId: "post-delete" }));
    await pglite.exec(insertReplySql({ id: "reply-cascade-2", postId: "post-delete" }));
    await pglite.exec(`DELETE FROM "ConnectDelivery"`);
    await pglite.exec(`DELETE FROM "TeamMessageBoardPost" WHERE "id" = 'post-delete'`);

    expect(await summary()).toEqual([
      "post:delete:post-delete->peerGuest",
      "post:delete:post-delete->peerSlack",
    ]);
  });

  it("enqueues a reply delete but never its cascaded nested replies", async () => {
    await pglite.exec(insertPostSql({ id: "post-nested", teamId: "teamHost" }));
    await pglite.exec(insertReplySql({ id: "reply-parent", postId: "post-nested" }));
    await pglite.exec(
      `INSERT INTO "TeamMessageBoardPostComment" ("id", "content", "postId", "repliesToId", "updatedAt", "authorId")
       VALUES ('reply-child', '"r"', 'post-nested', 'reply-parent', now(), 'member1')`,
    );
    await pglite.exec(`DELETE FROM "ConnectDelivery"`);
    await pglite.exec(`DELETE FROM "TeamMessageBoardPostComment" WHERE "id" = 'reply-parent'`);

    expect(await summary()).toEqual([
      "reply:delete:reply-parent->peerGuest",
      "reply:delete:reply-parent->peerSlack",
    ]);
  });

  it("enqueues nothing when a member deletion cascades to their posts and replies", async () => {
    await pglite.exec(
      insertPostSql({ id: "post-member2", teamId: "teamHost", authorId: "member2" }),
    );
    await pglite.exec(
      insertReplySql({ id: "reply-member2", postId: "post-member2", authorId: "member2" }),
    );
    await pglite.exec(insertPostSql({ id: "post-member1", teamId: "teamHost" }));
    await pglite.exec(
      insertReplySql({
        id: "reply-member2-elsewhere",
        postId: "post-member1",
        authorId: "member2",
      }),
    );
    await pglite.exec(`DELETE FROM "ConnectDelivery"`);
    await pglite.exec(`DELETE FROM "member" WHERE "id" = 'member2'`);

    const remaining = await pglite.query(
      `SELECT "id" FROM "TeamMessageBoardPost" WHERE "id" = 'post-member2'
       UNION ALL SELECT "id" FROM "TeamMessageBoardPostComment" WHERE "authorId" = 'member2'`,
    );

    expect(remaining.rows).toEqual([]);
    expect(await summary()).toEqual([]);
  });
});

describe("capture opt-outs", () => {
  it.each([
    ["reintersect.connect_apply", "on"],
    ["reintersect.connect_capture", "off"],
  ])("skips capture inside a transaction with %s = %s", async (setting, value) => {
    await pglite.transaction(async (tx) => {
      await tx.query("SELECT set_config($1, $2, true)", [setting, value]);
      await tx.query(insertPostSql({ id: `post-skip-${setting}`, teamId: "teamHost" }));
    });

    expect(await summary()).toEqual([]);

    await pglite.exec(insertPostSql({ id: `post-after-${setting}`, teamId: "teamHost" }));

    expect(await summary()).toHaveLength(2);
  });
});

describe("peer status", () => {
  it("keeps capturing while the source peer is paused", async () => {
    await setPeerStatus("peerHost", "paused");

    try {
      await pglite.exec(insertPostSql({ id: "post-paused-source", teamId: "teamHost" }));

      expect(await summary()).toEqual([
        "post:insert:post-paused-source->peerGuest",
        "post:insert:post-paused-source->peerSlack",
      ]);
    } finally {
      await setPeerStatus("peerHost", "active");
    }
  });

  it("enqueues nothing from a disconnected source peer", async () => {
    await setPeerStatus("peerHost", "disconnected");

    try {
      await pglite.exec(insertPostSql({ id: "post-disconnected-source", teamId: "teamHost" }));

      expect(await summary()).toEqual([]);
    } finally {
      await setPeerStatus("peerHost", "active");
    }
  });

  it.each(["disconnected", "gone"])("skips a %s target peer", async (status) => {
    await setPeerStatus("peerGuest", status);

    try {
      await pglite.exec(insertPostSql({ id: `post-target-${status}`, teamId: "teamHost" }));

      expect(await summary()).toEqual([`post:insert:post-target-${status}->peerSlack`]);
    } finally {
      await setPeerStatus("peerGuest", "active");
    }
  });
});

describe("call capture", () => {
  it("enqueues a call insert to every live target, rooted at its conversation", async () => {
    await pglite.exec(insertPostSql({ id: "post-call-insert", teamId: "teamHost" }));
    await clearDeliveries();
    await pglite.exec(insertCallSql({ id: "call-insert", postId: "post-call-insert" }));

    const rows = await deliveries();

    expect(await summary()).toEqual([
      "call:insert:call-insert->peerGuest",
      "call:insert:call-insert->peerSlack",
    ]);
    expect(rows.every((row) => row.sourceRootId === "post-call-insert")).toBe(true);
  });

  it("enqueues nothing for a call in a team without a peer", async () => {
    await pglite.exec(insertPostSql({ id: "post-call-lonely", teamId: "teamLonely" }));
    await pglite.exec(
      insertCallSql({ id: "call-lonely", postId: "post-call-lonely", teamId: "teamLonely" }),
    );

    expect(await summary()).toEqual([]);
  });

  it("folds updates into a delivery that is still pending and unclaimed", async () => {
    await pglite.exec(insertPostSql({ id: "post-call-fold", teamId: "teamHost" }));
    await clearDeliveries();
    await pglite.exec(insertCallSql({ id: "call-fold", postId: "post-call-fold" }));
    await updateCall("call-fold", `"shareToken" = 'rotated-call-fold', "title" = 'Pricing'`);
    await updateCall("call-fold", `"presentCount" = 1`);

    expect(await summary()).toEqual([
      "call:insert:call-fold->peerGuest",
      "call:insert:call-fold->peerSlack",
    ]);

    await clearDeliveries();
    await updateCall("call-fold", `"title" = 'Pricing review'`);
    await updateCall("call-fold", `"status" = 'live', "startedAt" = now()`);

    expect(await summary()).toEqual([
      "call:update:call-fold->peerGuest",
      "call:update:call-fold->peerSlack",
    ]);
  });

  it("queues a fresh update once the earlier delivery is claimed or finished", async () => {
    await seedCall("call-claimed");
    await updateCall("call-claimed", `"title" = 'First'`);
    await claimDeliveries();
    await updateCall("call-claimed", `"title" = 'Second'`);
    await pglite.exec(
      `UPDATE "ConnectDelivery" SET "state" = 'delivered', "finishedAt" = now() WHERE "attemptStartedAt" IS NULL`,
    );
    await updateCall("call-claimed", `"title" = 'Third'`);

    expect(await summary()).toEqual([
      "call:update:call-claimed->peerGuest",
      "call:update:call-claimed->peerGuest",
      "call:update:call-claimed->peerGuest",
      "call:update:call-claimed->peerSlack",
      "call:update:call-claimed->peerSlack",
      "call:update:call-claimed->peerSlack",
    ]);
  });

  it("never folds an update into a pending delete", async () => {
    await seedCall("call-after-delete");
    await pglite.exec(
      `INSERT INTO "ConnectDelivery" ("connectionId", "sourcePeerId", "targetPeerId", "objectKind", "op", "sourceRowId", "sourceRootId")
       VALUES ('conn1', 'peerHost', 'peerGuest', 'call', 'delete', 'call-after-delete', 'post-call-after-delete')`,
    );
    await updateCall("call-after-delete", `"title" = 'Renamed'`);

    expect(await summary()).toEqual([
      "call:delete:call-after-delete->peerGuest",
      "call:update:call-after-delete->peerGuest",
      "call:update:call-after-delete->peerSlack",
    ]);
  });

  it("sends presence and processing changes to Reintersect targets only", async () => {
    await seedCall("call-presence");
    await updateCall("call-presence", `"presentCount" = 2`);

    expect(await summary()).toEqual(["call:update:call-presence->peerGuest"]);

    await claimDeliveries();
    await updateCall("call-presence", `"processingStatus" = 'transcribing'`);
    await claimDeliveries();
    await updateCall("call-presence", `"degraded" = true`);

    expect(await summary()).toEqual([
      "call:update:call-presence->peerGuest",
      "call:update:call-presence->peerGuest",
      "call:update:call-presence->peerGuest",
    ]);
  });

  it("sends a summary to Reintersect targets on the call and to Slack as a summary", async () => {
    await seedCall("call-summary");
    await updateCall("call-summary", `"summary" = '{"headline": "Agreed pricing"}'::jsonb`);

    const rows = await deliveries();

    expect(await summary()).toEqual([
      "call:update:call-summary->peerGuest",
      "callSummary:update:call-summary->peerSlack",
    ]);
    expect(rows.every((row) => row.sourceRootId === "post-call-summary")).toBe(true);

    await clearDeliveries();
    await updateCall("call-summary", `"recapDeletedAt" = now(), "summary" = NULL`);

    expect(await summary()).toEqual([
      "call:update:call-summary->peerGuest",
      "callSummary:update:call-summary->peerSlack",
    ]);
  });

  it("sends a card change and a summary change together without duplicates", async () => {
    await seedCall("call-ended");
    await updateCall(
      "call-ended",
      `"status" = 'ended', "endedAt" = now(), "summary" = '{"headline": "Done"}'::jsonb`,
    );

    expect(await summary()).toEqual([
      "call:update:call-ended->peerGuest",
      "call:update:call-ended->peerSlack",
      "callSummary:update:call-ended->peerSlack",
    ]);
  });

  it("ignores columns the mirror does not carry and unchanged values", async () => {
    await seedCall("call-quiet");
    await updateCall(
      "call-quiet",
      `"liveHeadline" = 'Talking pricing', "note" = 'Bring numbers', "transcriptVersion" = 3`,
    );
    await updateCall("call-quiet", `"title" = NULL, "presentCount" = 0`);

    expect(await summary()).toEqual([]);
  });
});

describe("call participant capture", () => {
  it("captures invitations, joins and RSVPs for Reintersect targets only", async () => {
    await seedCall("call-people");
    await pglite.exec(insertParticipantSql({ id: "participant-1", callId: "call-people" }));

    expect(await summary()).toEqual(["call:update:call-people->peerGuest"]);

    await pglite.exec(
      `UPDATE "CallParticipant" SET "present" = true, "firstJoinedAt" = now() WHERE "id" = 'participant-1'`,
    );

    expect(await summary()).toEqual(["call:update:call-people->peerGuest"]);

    await claimDeliveries();
    await pglite.exec(
      `UPDATE "CallParticipant" SET "rsvp" = 'going', "rsvpAt" = now() WHERE "id" = 'participant-1'`,
    );

    expect(await summary()).toEqual([
      "call:update:call-people->peerGuest",
      "call:update:call-people->peerGuest",
    ]);
  });

  it("ignores participant columns the mirror does not carry", async () => {
    await seedCall("call-people-quiet");
    await pglite.exec(insertParticipantSql({ id: "participant-2", callId: "call-people-quiet" }));
    await clearDeliveries();
    await pglite.exec(
      `UPDATE "CallParticipant" SET "lastJoinedAt" = now(), "joinCount" = 2, "present" = false WHERE "id" = 'participant-2'`,
    );

    expect(await summary()).toEqual([]);
  });
});

describe("call delete capture", () => {
  it("enqueues an explicit call delete", async () => {
    await seedCall("call-delete");
    await pglite.exec(`DELETE FROM "Call" WHERE "id" = 'call-delete'`);

    expect(await summary()).toEqual([
      "call:delete:call-delete->peerGuest",
      "call:delete:call-delete->peerSlack",
    ]);
  });

  it("enqueues only the conversation delete when a call goes with its conversation", async () => {
    await seedCall("call-cascade");
    await pglite.exec(insertParticipantSql({ id: "participant-3", callId: "call-cascade" }));
    await clearDeliveries();
    await pglite.exec(`DELETE FROM "TeamMessageBoardPost" WHERE "id" = 'post-call-cascade'`);

    const remaining = await pglite.query(`SELECT "id" FROM "Call" WHERE "id" = 'call-cascade'`);

    expect(remaining.rows).toEqual([]);
    expect(await summary()).toEqual([
      "post:delete:post-call-cascade->peerGuest",
      "post:delete:post-call-cascade->peerSlack",
    ]);
  });

  it("enqueues nothing when a deleted circle takes its calls with it", async () => {
    await pglite.exec(`
      INSERT INTO "Team" ("id", "name", "emoji", "slug", "orgId") VALUES ('teamGone', 'Gone', 'x', 'gone', 'org1');
      INSERT INTO "TeamConnection" ("id", "status", "updatedAt") VALUES ('conn2', 'active', now());
      INSERT INTO "TeamConnectionPeer" ("id", "connectionId", "kind", "role", "status", "teamId", "displayName", "updatedAt") VALUES
        ('peerGoneHost', 'conn2', 'reintersect', 'host', 'active', 'teamGone', 'Gone', now()),
        ('peerGoneSlack', 'conn2', 'slack', 'peer', 'active', NULL, 'Slack', now());
    `);
    await pglite.exec(insertPostSql({ id: "post-call-gone", teamId: "teamGone" }));
    await pglite.exec(
      insertCallSql({ id: "call-gone", postId: "post-call-gone", teamId: "teamGone" }),
    );
    await clearDeliveries();
    await pglite.exec(`DELETE FROM "Team" WHERE "id" = 'teamGone'`);

    expect(await summary()).toEqual([]);
  });

  it("enqueues nothing when a member deletion cascades to the calls they created", async () => {
    await pglite.exec(`
      INSERT INTO "user" ("id", "name", "email", "emailVerified", "updatedAt")
        VALUES ('user3', 'Cy', 'cy@example.com', true, now());
      INSERT INTO "member" ("id", "organizationId", "userId", "role", "updatedAt")
        VALUES ('member3', 'org1', 'user3', 'member', now());
      INSERT INTO "Actor" ("id", "kind", "memberId") VALUES ('member3', 'member', 'member3');
    `);
    await pglite.exec(insertPostSql({ id: "post-call-member3", teamId: "teamHost" }));
    await pglite.exec(
      insertCallSql({ id: "call-member3", postId: "post-call-member3", createdById: "member3" }),
    );
    await clearDeliveries();
    await pglite.exec(`DELETE FROM "member" WHERE "id" = 'member3'`);

    const remaining = await pglite.query(
      `SELECT "id" FROM "Call" WHERE "id" = 'call-member3'
       UNION ALL SELECT "id" FROM "TeamMessageBoardPost" WHERE "id" = 'post-call-member3'`,
    );

    expect(remaining.rows).toEqual([{ id: "post-call-member3" }]);
    expect(await summary()).toEqual([]);
  });
});

const BLOCK_APP_SQL = `
INSERT INTO "App" ("id", "slug", "name", "organizationId", "clientId", "updatedAt")
  VALUES ('app1', 'acme-deploys', 'Acme Deploys', 'org1', 'rac_acme', now())
  ON CONFLICT DO NOTHING;
INSERT INTO "AppVersion" ("id", "appId", "number", "manifest", "manifestHash", "accessDigest", "createdVia")
  VALUES ('version1', 'app1', 1, '{}', 'hash', 'digest', 'Member')
  ON CONFLICT DO NOTHING;
INSERT INTO "AppInstall" ("id", "appId", "organizationId", "kind", "versionId", "updatedAt")
  VALUES ('install1', 'app1', 'org1', 'Workspace', 'version1', now())
  ON CONFLICT DO NOTHING;
`;

interface InsertBlockOptions {
  readonly id: string;
  readonly postId: string | null;
  readonly commentId?: string;
}

const insertBlockSql = ({ id, postId, commentId }: InsertBlockOptions) =>
  `INSERT INTO "IntegrationBlock" ("id", "appId", "installId", "organizationId", "teamId", "postId",
     "commentId", "blockType", "tree", "treeText", "summary", "insertSource", "updatedAt")
   VALUES ('${id}', 'app1', 'install1', 'org1', 'teamHost', ${postId === null ? "NULL" : `'${postId}'`},
     ${commentId === undefined ? "NULL" : `'${commentId}'`}, 'deploy', '{}', '', 'Open', 'Api', now())`;

const updateBlock = (id: string, assignments: string) =>
  pglite.exec(`UPDATE "IntegrationBlock" SET ${assignments} WHERE "id" = '${id}'`);

describe("integration block capture", () => {
  it("queues an update of the post or reply that holds a block once it renders again", async () => {
    await pglite.exec(BLOCK_APP_SQL);
    await pglite.exec(insertPostSql({ id: "post-block", teamId: "teamHost" }));
    await pglite.exec(insertReplySql({ id: "reply-block", postId: "post-block" }));
    await pglite.exec(insertBlockSql({ id: "block-post", postId: "post-block" }));
    await pglite.exec(
      insertBlockSql({ id: "block-reply", postId: "post-block", commentId: "reply-block" }),
    );
    await clearDeliveries();
    await updateBlock("block-post", `"revision" = 1, "summary" = 'Approved'`);
    await updateBlock("block-post", `"final" = true`);
    await updateBlock("block-reply", `"revision" = 1`);

    expect(await deliveries()).toEqual([
      {
        sourcePeerId: "peerHost",
        targetPeerId: "peerGuest",
        objectKind: "post",
        op: "update",
        sourceRowId: "post-block",
        sourceRootId: "post-block",
      },
      {
        sourcePeerId: "peerHost",
        targetPeerId: "peerGuest",
        objectKind: "reply",
        op: "update",
        sourceRowId: "reply-block",
        sourceRootId: "post-block",
      },
      {
        sourcePeerId: "peerHost",
        targetPeerId: "peerSlack",
        objectKind: "post",
        op: "update",
        sourceRowId: "post-block",
        sourceRootId: "post-block",
      },
      {
        sourcePeerId: "peerHost",
        targetPeerId: "peerSlack",
        objectKind: "reply",
        op: "update",
        sourceRowId: "reply-block",
        sourceRootId: "post-block",
      },
    ]);
  });

  it("ignores pending blocks and columns the copies do not carry", async () => {
    await pglite.exec(BLOCK_APP_SQL);
    await pglite.exec(insertBlockSql({ id: "block-pending", postId: null }));
    await updateBlock("block-pending", `"revision" = 1`);
    await pglite.exec(insertPostSql({ id: "post-quiet-block", teamId: "teamHost" }));
    await pglite.exec(insertBlockSql({ id: "block-quiet", postId: "post-quiet-block" }));
    await clearDeliveries();
    await updateBlock("block-quiet", `"staleAfter" = now(), "renderedAt" = now(), "revision" = 0`);

    expect(await summary()).toEqual([]);
  });
});

describe("pending coalesce index", () => {
  it("indexes only pending deliveries", async () => {
    const result = await pglite.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE indexname = 'ConnectDelivery_pending_coalesce_idx'`,
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.indexdef).toMatch(
      /\("targetPeerId", "sourceRowId", "objectKind"\) WHERE \(state = 'pending'/,
    );
  });
});
