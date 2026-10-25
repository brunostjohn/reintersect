import type { VoiceMemoSummary } from "@reintersect/voice";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { followMemoExternals, memoPromiseFollows, memoWaitFollows } from "./followExternals.ts";

const SUMMARY: VoiceMemoSummary = {
  version: 1,
  headline: "Acme quote",
  gist: "Sam owes the quote and the signed copy.",
  topics: [],
  items: [
    {
      kind: "ask",
      text: "Send the signed copy",
      speaker: 0,
      owner: null,
      addressee: 1,
      segmentSeq: 0,
    },
    {
      kind: "action",
      text: "Send the quote by Friday",
      speaker: 1,
      owner: 1,
      addressee: null,
      segmentSeq: 1,
    },
  ],
};

const SENT_AT = new Date("2026-10-23T09:00:00.000Z");

const outsider = (name: string) => `person-memo-${name}`;

const DOC = { type: "doc", content: [] };

interface SeedMemoOptions {
  readonly resolution: "auto" | "labeled";
}

const seedMemo = Effect.fn("test.followExternals.seedMemo")(function* ({
  resolution,
}: SeedMemoOptions) {
  const db = yield* PrismaService;

  const commentId = createId();
  const fileUploadId = createId();
  const postId = createId();
  const probable = resolution === "auto";

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      authorId: BRUNO_MEMBER_ID,
      teamId: ALL_HANDS_TEAM_ID,
      title: DOC,
      content: DOC,
    },
  });
  yield* db.conversationCard.create({
    data: { id: postId, teamId: ALL_HANDS_TEAM_ID, titleText: "Acme quote" },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: commentId,
      teamId: ALL_HANDS_TEAM_ID,
      postId,
      authorId: BRUNO_MEMBER_ID,
      content: DOC,
    },
  });
  yield* db.fileUpload.create({
    data: {
      id: fileUploadId,
      fileName: "memo.webm",
      mimeType: "audio/webm",
      fileSize: 48_000,
      memberId: BRUNO_MEMBER_ID,
      bucket: "test",
      objectUrl: `https://files.example.com/${fileUploadId}.webm`,
      status: "Uploaded",
      commentId,
      teamId: ALL_HANDS_TEAM_ID,
    },
  });
  yield* Effect.forEach(
    ["sam", "priya"],
    (name) =>
      db.person.create({
        data: {
          id: outsider(name),
          organizationId: REINTERSECT_ORG_ID,
          kind: "external",
          name,
          normalizedName: name,
        },
      }),
    { discard: true },
  );

  const memo = yield* db.voiceMemo.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      fileUploadId,
      teamId: ALL_HANDS_TEAM_ID,
      commentId,
      senderMemberId: BRUNO_MEMBER_ID,
      durationMs: 30_000,
      status: "ready",
      summary: SUMMARY,
      createdAt: SENT_AT,
    },
    select: { id: true },
  });
  const sender = yield* db.voiceMemoSpeaker.create({
    data: { memoId: memo.id, index: 0, resolution: "pending" },
    select: { id: true },
  });
  const asked = yield* db.voiceMemoSpeaker.create({
    data: { memoId: memo.id, index: 1, personId: outsider("sam"), resolution },
    select: { id: true },
  });

  yield* db.voiceMemoSegment.createMany({
    data: [
      {
        memoId: memo.id,
        seq: 0,
        speakerId: sender.id,
        startMs: 0,
        endMs: 4000,
        text: "Sam, can you send me the signed copy?",
        wordCount: 7,
      },
      {
        memoId: memo.id,
        seq: 1,
        speakerId: asked.id,
        startMs: 4000,
        endMs: 8000,
        text: "I'll send the quote by Friday.",
        wordCount: 6,
      },
    ],
  });

  const wait = yield* db.conversationExternalWait.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId,
      personId: outsider("sam"),
      since: SENT_AT,
      why: "Send the signed copy",
      source: "memo",
      sourceRef: `${memo.id}:0`,
      probable,
    },
    select: { id: true },
  });
  const promise = yield* db.personPromise.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      personId: outsider("sam"),
      teamId: ALL_HANDS_TEAM_ID,
      owedToMemberId: BRUNO_MEMBER_ID,
      text: "Send the quote by Friday",
      quote: "I'll send the quote by Friday.",
      source: "memo",
      sourceKey: `memo:${memo.id}:1`,
      voiceMemoId: memo.id,
      probable,
    },
    select: { id: true },
  });

  return { memoId: memo.id, postId, speakerId: asked.id, waitId: wait.id, promiseId: promise.id };
});

const fabiaPerson = Effect.flatMap(PrismaService, (db) =>
  db.person.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "member",
      memberId: FABIA_MEMBER_ID,
      name: "Fabia Ramos",
      normalizedName: "fabia ramos",
    },
    select: { id: true },
  }),
);

const externalsOf = (memoId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.all({
      waits: db.conversationExternalWait.findMany({
        where: { sourceRef: `${memoId}:0` },
        select: { personId: true, postId: true, why: true, probable: true },
      }),
      promises: db.personPromise.findMany({
        where: { sourceKey: `memo:${memoId}:1` },
        select: { personId: true, probable: true },
      }),
    }),
  );

const relabelSpeaker = (speakerId: string, personId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.voiceMemoSpeaker.update({
      where: { id: speakerId },
      data: { personId, resolution: "labeled" },
    }),
  );

interface RelabelAndFollowOptions {
  readonly memoId: string;
  readonly speakerId: string;
  readonly personId: string;
}

const relabelAndFollow = Effect.fn("test.followExternals.relabel")(function* ({
  memoId,
  speakerId,
  personId,
}: RelabelAndFollowOptions) {
  yield* relabelSpeaker(speakerId, personId);
  yield* followMemoExternals(memoId);
});

describe("memoWaitFollows", () => {
  const wait = (id: string, personId: string, probable = false) => ({
    id,
    personId,
    postId: "post_1",
    sourceRef: "memo_1:0",
    probable,
  });
  const asked = (personId: string, probable = false) => ({
    personId,
    probable,
    segmentSeq: 0,
    text: "Send the signed copy",
    quote: null,
  });

  it("moves a wait to whoever the asked voice is now and keeps a right one with its current flag", () => {
    expect(
      memoWaitFollows({
        memoId: "memo_1",
        open: [wait("wait_sam", "person_sam"), wait("wait_quinn", "person_quinn", true)],
        waits: [asked("person_priya", true), asked("person_quinn")],
      }),
    ).toStrictEqual([
      {
        wait: wait("wait_quinn", "person_quinn", true),
        personId: Option.some("person_quinn"),
        probable: false,
      },
      {
        wait: wait("wait_sam", "person_sam"),
        personId: Option.some("person_priya"),
        probable: true,
      },
    ]);
  });

  it("retracts a wait whose asked voice is no longer an outside person", () => {
    expect(
      memoWaitFollows({ memoId: "memo_1", open: [wait("wait_sam", "person_sam")], waits: [] }),
    ).toStrictEqual([
      { wait: wait("wait_sam", "person_sam"), personId: Option.none(), probable: false },
    ]);
  });
});

describe("memoPromiseFollows", () => {
  const owned = (personId: string, segmentSeq: number, probable = false) => ({
    personId,
    probable,
    segmentSeq,
    text: "Send the quote",
    quote: null,
  });

  it("moves, reflags or drops a promise from its line's current owner", () => {
    expect(
      memoPromiseFollows({
        memoId: "memo_1",
        open: [
          { id: "moved", personId: "person_sam", sourceKey: "memo:memo_1:1", probable: false },
          { id: "kept", personId: "person_quinn", sourceKey: "memo:memo_1:2", probable: false },
          { id: "confirmed", personId: "person_ada", sourceKey: "memo:memo_1:4", probable: true },
          { id: "dropped", personId: "person_sam", sourceKey: "memo:memo_1:3", probable: false },
        ],
        promises: [owned("person_priya", 1), owned("person_quinn", 2), owned("person_ada", 4)],
      }),
    ).toStrictEqual([
      { id: "moved", next: Option.some({ personId: "person_priya", probable: false }) },
      { id: "confirmed", next: Option.some({ personId: "person_ada", probable: false }) },
      { id: "dropped", next: Option.none() },
    ]);
  });
});

describe("followMemoExternals", () => {
  it.effect("moves the memo's wait and promise when the asked speaker is relabeled", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedMemo({ resolution: "labeled" });

      yield* relabelAndFollow({
        memoId: seeded.memoId,
        speakerId: seeded.speakerId,
        personId: outsider("priya"),
      });

      expect(
        yield* db.conversationExternalWait.findMany({
          where: { sourceRef: `${seeded.memoId}:0` },
          select: { id: true, personId: true, postId: true, since: true, why: true },
        }),
      ).toStrictEqual([
        {
          id: seeded.waitId,
          personId: outsider("priya"),
          postId: seeded.postId,
          since: SENT_AT,
          why: "Send the signed copy",
        },
      ]);
      expect(
        yield* db.personPromise.findUniqueOrThrow({
          where: { id: seeded.promiseId },
          select: { personId: true, sourceKey: true },
        }),
      ).toStrictEqual({ personId: outsider("priya"), sourceKey: `memo:${seeded.memoId}:1` });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("retracts the memo's wait and promise when the speaker is a workspace member", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedMemo({ resolution: "labeled" });
      const fabia = yield* fabiaPerson;

      yield* relabelAndFollow({
        memoId: seeded.memoId,
        speakerId: seeded.speakerId,
        personId: fabia.id,
      });

      expect(yield* db.conversationExternalWait.count({ where: { id: seeded.waitId } })).toBe(0);
      expect(yield* db.personPromise.count({ where: { id: seeded.promiseId } })).toBe(0);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "records a wait and promise once a member speaker is relabeled as an outside person",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const seeded = yield* seedMemo({ resolution: "labeled" });
        const fabia = yield* fabiaPerson;

        yield* db.voiceMemoSpeaker.update({
          where: { id: seeded.speakerId },
          data: { personId: fabia.id },
        });
        yield* db.conversationExternalWait.delete({ where: { id: seeded.waitId } });
        yield* db.personPromise.delete({ where: { id: seeded.promiseId } });
        yield* relabelAndFollow({
          memoId: seeded.memoId,
          speakerId: seeded.speakerId,
          personId: outsider("priya"),
        });

        expect(yield* externalsOf(seeded.memoId)).toStrictEqual({
          waits: [
            {
              personId: outsider("priya"),
              postId: seeded.postId,
              why: "Send the signed copy",
              probable: false,
            },
          ],
          promises: [{ personId: outsider("priya"), probable: false }],
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("ends on Priya after Sam, then a member, then Priya", () =>
    Effect.gen(function* () {
      const seeded = yield* seedMemo({ resolution: "labeled" });
      const fabia = yield* fabiaPerson;

      yield* relabelAndFollow({
        memoId: seeded.memoId,
        speakerId: seeded.speakerId,
        personId: fabia.id,
      });

      expect(yield* externalsOf(seeded.memoId)).toStrictEqual({ waits: [], promises: [] });

      yield* relabelAndFollow({
        memoId: seeded.memoId,
        speakerId: seeded.speakerId,
        personId: outsider("priya"),
      });

      expect(yield* externalsOf(seeded.memoId)).toMatchObject({
        waits: [{ personId: outsider("priya"), postId: seeded.postId }],
        promises: [{ personId: outsider("priya") }],
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("clears probable on the wait and promise when a guessed speaker is confirmed", () =>
    Effect.gen(function* () {
      const seeded = yield* seedMemo({ resolution: "auto" });

      yield* relabelAndFollow({
        memoId: seeded.memoId,
        speakerId: seeded.speakerId,
        personId: outsider("sam"),
      });

      expect(yield* externalsOf(seeded.memoId)).toMatchObject({
        waits: [{ personId: outsider("sam"), probable: false }],
        promises: [{ personId: outsider("sam"), probable: false }],
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
