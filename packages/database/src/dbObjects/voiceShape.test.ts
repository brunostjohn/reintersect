import { execFileSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { Array } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { VECTOR_EXTENSION_SQL } from "./extensions.ts";
import { renderGroup } from "./render.ts";
import { VOICE_SHAPE } from "./voiceShape.ts";

const EMBEDDING_DIMS = 256;

const SEED = `
INSERT INTO "organization" ("id", "name", "updatedAt") VALUES ('org1', 'Org', now());
INSERT INTO "user" ("id", "name", "email", "emailVerified", "updatedAt")
  VALUES ('user1', 'User', 'user1@example.com', true, now()), ('user2', 'Other', 'user2@example.com', true, now());
INSERT INTO "member" ("id", "organizationId", "userId", "role", "updatedAt")
  VALUES ('mem1', 'org1', 'user1', 'owner', now()), ('mem2', 'org1', 'user2', 'member', now());
INSERT INTO "Team" ("id", "name", "emoji", "slug", "orgId") VALUES ('team1', 'Team', 'T', 'team', 'org1');
INSERT INTO "Actor" ("id", "kind", "displayName") VALUES ('actor1', 'imported', 'User');
INSERT INTO "TeamMessageBoardPostComment" ("id", "content", "teamId", "authorId", "updatedAt")
  VALUES ('comment1', '{}', 'team1', 'actor1', now());
INSERT INTO "MemberChatMessage" ("id", "content", "fromMemberId", "toMemberId", "updatedAt")
  VALUES ('dm1', '{}', 'mem1', 'mem2', now());
INSERT INTO "fileUploads" ("id", "fileName", "mimeType", "fileSize", "memberId", "bucket", "objectUrl", "updatedAt")
  VALUES
    ('file1', 'a.webm', 'audio/webm', 1, 'mem1', 'b', 'u1', now()),
    ('file2', 'b.webm', 'audio/webm', 1, 'mem1', 'b', 'u2', now()),
    ('file3', 'c.webm', 'audio/webm', 1, 'mem1', 'b', 'u3', now()),
    ('file4', 'd.webm', 'audio/webm', 1, 'mem1', 'b', 'u4', now());
INSERT INTO "Call" ("id", "organizationId", "createdById", "shareToken", "roomName", "updatedAt")
  VALUES ('call1', 'org1', 'mem1', 'share1', 'room1', now());
INSERT INTO "CallParticipant" ("id", "callId", "kind", "identity", "memberId", "roomDevice")
  VALUES ('device1', 'call1', 'member', 'member:mem1', 'mem1', true);
INSERT INTO "Person" ("id", "organizationId", "kind", "memberId", "name", "normalizedName", "updatedAt")
  VALUES ('person1', 'org1', 'member', 'mem1', 'User', 'user', now());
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

const oneHot = (index: number) =>
  `[${Array.makeBy(EMBEDDING_DIMS, (dimension) => (dimension === index ? 1 : 0)).join(",")}]`;

const insertMemo = (pglite: PGlite, values: string) =>
  pglite.exec(
    `INSERT INTO "VoiceMemo" ("id", "organizationId", "fileUploadId", "teamId", "commentId", "memberChatMessageId", "senderMemberId", "durationMs", "updatedAt") VALUES ${values}`,
  );

const insertClip = (pglite: PGlite, values: string) =>
  pglite.exec(
    `INSERT INTO "VoiceSpeakerClip" ("id", "organizationId", "callParticipantId", "memoSpeakerId", "clipKey", "startMs", "endMs", "speechMs", "model", "modelVersion") VALUES ${values}`,
  );

const insertParticipant = (pglite: PGlite, values: string) =>
  pglite.exec(
    `INSERT INTO "CallParticipant" ("id", "callId", "kind", "identity", "deviceParticipantId", "voiceIndex") VALUES ${values}`,
  );

const insertPerson = (pglite: PGlite, values: string) =>
  pglite.exec(
    `INSERT INTO "Person" ("id", "organizationId", "kind", "memberId", "name", "normalizedName", "updatedAt") VALUES ${values}`,
  );

const insertVoiceprint = (pglite: PGlite, values: string) =>
  pglite.exec(
    `INSERT INTO "Voiceprint" ("id", "organizationId", "personId", "model", "modelVersion", "embedding", "speechMs", "channel", "source", "clipKey", "clipStartMs", "clipEndMs", "quality") VALUES ${values}`,
  );

describe("voice shape objects", () => {
  const pglite = new PGlite({ extensions: { vector } });

  beforeAll(async () => {
    await pglite.exec(VECTOR_EXTENSION_SQL);
    await pglite.exec(schemaSql());
    await pglite.exec(renderGroup(VOICE_SHAPE));
    await pglite.exec(SEED);
  }, 120_000);

  afterAll(() => pglite.close());

  it("applies the group idempotently", async () => {
    await pglite.exec(renderGroup(VOICE_SHAPE));
    await pglite.exec(renderGroup(VOICE_SHAPE));

    const checks = await pglite.query<{ count: number }>(
      `SELECT count(*)::int AS "count" FROM pg_constraint WHERE conname = 'VoiceMemo_message_check'`,
    );

    expect(checks.rows[0]?.count).toBe(1);
  });

  it("files a memo on exactly one of a chat message or a direct message", async () => {
    await insertMemo(
      pglite,
      `('memo1', 'org1', 'file1', 'team1', 'comment1', NULL, 'mem1', 1000, now())`,
    );
    await insertMemo(pglite, `('memo2', 'org1', 'file2', NULL, NULL, 'dm1', 'mem1', 1000, now())`);

    await expect(
      insertMemo(pglite, `('memo3', 'org1', 'file3', 'team1', NULL, NULL, 'mem1', 1000, now())`),
    ).rejects.toThrow(/VoiceMemo_message_check/);
    await expect(
      insertMemo(
        pglite,
        `('memo4', 'org1', 'file4', 'team1', 'comment1', 'dm1', 'mem1', 1000, now())`,
      ),
    ).rejects.toThrow(/VoiceMemo_message_check/);
  });

  it("gives a voice clip exactly one owner", async () => {
    await pglite.exec(
      `INSERT INTO "VoiceMemoSpeaker" ("id", "memoId", "index") VALUES ('speaker1', 'memo1', 0)`,
    );
    await insertClip(pglite, `('clip1', 'org1', 'device1', NULL, 'k1', 0, 3000, 3000, 'm', 'v1')`);
    await insertClip(pglite, `('clip2', 'org1', NULL, 'speaker1', 'k2', 0, 3000, 3000, 'm', 'v1')`);

    await expect(
      insertClip(pglite, `('clip3', 'org1', NULL, NULL, 'k3', 0, 3000, 3000, 'm', 'v1')`),
    ).rejects.toThrow(/VoiceSpeakerClip_owner_check/);
    await expect(
      insertClip(
        pglite,
        `('clip4', 'org1', 'device1', 'speaker1', 'k4', 0, 3000, 3000, 'm', 'v1')`,
      ),
    ).rejects.toThrow(/VoiceSpeakerClip_owner_check/);
  });

  it("ties a voice participant to its device and index, and only a voice participant", async () => {
    await insertParticipant(
      pglite,
      `('voice1', 'call1', 'voice', 'voice:device1:0', 'device1', 0)`,
    );

    await expect(
      insertParticipant(pglite, `('voice2', 'call1', 'voice', 'voice:device1:1', 'device1', NULL)`),
    ).rejects.toThrow(/CallParticipant_voice_shape_check/);
    await expect(
      insertParticipant(pglite, `('voice3', 'call1', 'voice', 'voice:none:0', NULL, 0)`),
    ).rejects.toThrow(/CallParticipant_voice_shape_check/);
    await expect(
      insertParticipant(pglite, `('guest1', 'call1', 'guest', 'guest:1', 'device1', 1)`),
    ).rejects.toThrow(/CallParticipant_voice_shape_check/);
    await expect(
      insertParticipant(pglite, `('guest2', 'call1', 'guest', 'guest:2', 'device1', NULL)`),
    ).rejects.toThrow(/CallParticipant_voice_shape_check/);
    await expect(
      insertParticipant(pglite, `('guest3', 'call1', 'guest', 'guest:3', NULL, 2)`),
    ).rejects.toThrow(/CallParticipant_voice_shape_check/);
  });

  it("links a member only from a member Person", async () => {
    await insertPerson(pglite, `('person2', 'org1', 'external', NULL, 'Sam', 'sam', now())`);

    await expect(
      insertPerson(pglite, `('person3', 'org1', 'external', 'mem2', 'Other', 'other', now())`),
    ).rejects.toThrow(/Person_member_kind_check/);
  });

  it("stores 256-dimension embeddings and ranks them by cosine distance", async () => {
    await insertVoiceprint(
      pglite,
      `('print1', 'org1', 'person1', 'm', 'v1', '${oneHot(0)}', 4000, 'memo', 'memo', 'k1', 0, 4000, 0.9),
       ('print2', 'org1', 'person2', 'm', 'v1', '${oneHot(1)}', 4000, 'room', 'meeting', 'k2', 0, 4000, 0.8)`,
    );

    const nearest = await pglite.query<{ id: string }>(
      `SELECT "id" FROM "Voiceprint" ORDER BY "embedding" <=> '${oneHot(1)}' LIMIT 1`,
    );

    expect(nearest.rows.map(({ id }) => id)).toEqual(["print2"]);
    await expect(
      insertVoiceprint(
        pglite,
        `('print3', 'org1', 'person1', 'm', 'v1', '[1,0,0]', 4000, 'memo', 'memo', 'k3', 0, 4000, 0.9)`,
      ),
    ).rejects.toThrow(/dimensions/);
  });
});
