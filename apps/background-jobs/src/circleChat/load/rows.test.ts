import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Clock, Duration, Effect } from "effect";
import { send, TEAM_ID } from "#circleChat/jobs/testFixtures";
import { loadTargetRows } from "./rows.ts";

const memoMessage = Effect.fn("test.memoMessage")(function* (createdAt: Date) {
  const db = yield* PrismaService;

  const commentId = yield* send({ text: "Voice memo" });
  const upload = yield* db.fileUpload.create({
    data: {
      fileName: "memo.webm",
      mimeType: "audio/webm",
      fileSize: 2048,
      memberId: BRUNO_MEMBER_ID,
      bucket: "aphrodite",
      objectUrl: `voice/memos/${createId()}.webm`,
      status: "Uploaded",
      uploadLocation: "Comment",
      locationId: commentId,
      teamId: TEAM_ID,
      commentId,
    },
    select: { id: true },
  });
  const memo = yield* db.voiceMemo.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      fileUploadId: upload.id,
      teamId: TEAM_ID,
      commentId,
      senderMemberId: BRUNO_MEMBER_ID,
      durationMs: 12_000,
      createdAt,
    },
    select: { id: true },
  });

  return { commentId, memoId: memo.id };
});

const placeTargetIds = Effect.gen(function* () {
  const nowMs = yield* Clock.currentTimeMillis;

  const { rows } = yield* loadTargetRows({
    teamId: TEAM_ID,
    requestKey: `test-${createId()}`,
    pass: "place",
    targetIds: [],
    nowMs,
  });

  return Array.map(rows, ({ id }) => id);
});

const stageMessage = Effect.fn("test.stageMessage")(function* (text: string) {
  const db = yield* PrismaService;

  const { id } = yield* db.teamMessageBoardPostComment.create({
    data: {
      teamId: TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      content: textDocument(text),
      filing: "pending",
      uploadStaged: true,
      createdAt: new Date(),
    },
    select: { id: true },
  });

  return id;
});

const publishStaged = Effect.fn("test.publishStaged")(function* (messageId: string) {
  const db = yield* PrismaService;

  const publishedAt = new Date();

  yield* db.teamMessageBoardPostComment.update({
    where: { id: messageId },
    data: { uploadStaged: false, publishedAt, createdAt: publishedAt },
  });
  yield* db.circleStreamEntry.create({
    data: {
      id: createUlid(publishedAt.getTime()),
      teamId: TEAM_ID,
      kind: "message",
      messageId,
      createdAt: publishedAt,
    },
  });
});

describe("placement of staged messages", () => {
  it.effect(
    "places a staged message only after it publishes",
    () =>
      Effect.gen(function* () {
        const plain = yield* send({ text: "Lunch at noon?" });
        const staged = yield* stageMessage("Here's the floor plan");

        const whileStaged = yield* placeTargetIds;

        yield* publishStaged(staged);

        const published = yield* placeTargetIds;

        expect(whileStaged).toContain(plain);
        expect(whileStaged).not.toContain(staged);
        expect(published).toEqual(expect.arrayContaining([plain, staged]));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("placement hold for voice memos", () => {
  it.effect(
    "leaves a message out of placement until its voice memo is transcribed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const plain = yield* send({ text: "Lunch at noon?" });
        const { commentId, memoId } = yield* memoMessage(new Date());

        const pending = yield* placeTargetIds;

        yield* db.voiceMemo.update({ where: { id: memoId }, data: { status: "transcribing" } });

        const transcribing = yield* placeTargetIds;

        yield* db.voiceMemo.update({ where: { id: memoId }, data: { status: "ready" } });

        const ready = yield* placeTargetIds;

        expect(pending).toContain(plain);
        expect(pending).not.toContain(commentId);
        expect(transcribing).not.toContain(commentId);
        expect(ready).toEqual(expect.arrayContaining([plain, commentId]));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "stops holding a memo that has been stuck for more than half an hour",
    () =>
      Effect.gen(function* () {
        const nowMs = yield* Clock.currentTimeMillis;

        const { commentId } = yield* memoMessage(
          new Date(nowMs - Duration.toMillis(Duration.minutes(31))),
        );

        expect(yield* placeTargetIds).toContain(commentId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
