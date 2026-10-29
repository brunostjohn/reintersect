import type { VoiceMemoStatus } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { voiceMemoNode } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";

export const MEMO_WORDS = "Forty is the floor for Acme, and procurement signs on Thursday.";

export const MEMO_SPEAKER = "Sam Lee";

export const MEMO_DURATION_MS = 64_000;

export const memoContent = (fileUploadId: string, text?: string): JSONContent => ({
  type: "doc",
  content: [
    ...(text === undefined ? [] : [{ type: "paragraph", content: [{ type: "text", text }] }]),
    voiceMemoNode({
      id: fileUploadId,
      durationMs: MEMO_DURATION_MS,
      peaks: [],
      mimeType: "audio/webm",
      size: 48_000,
    }),
  ],
});

export const speakStoryMemo = Effect.fn("test.stories.speakMemo")(function* (memoId: string) {
  const db = yield* PrismaService;

  const person = yield* db.person.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "external",
      name: MEMO_SPEAKER,
      normalizedName: "sam lee",
    },
    select: { id: true },
  });
  const speaker = yield* db.voiceMemoSpeaker.create({
    data: { memoId, index: 0, personId: person.id, resolution: "auto" },
    select: { id: true },
  });

  yield* db.voiceMemoSegment.create({
    data: {
      memoId,
      seq: 0,
      speakerId: speaker.id,
      startMs: 1000,
      endMs: 6000,
      text: MEMO_WORDS,
      wordCount: 11,
    },
  });
  yield* db.voiceMemo.update({ where: { id: memoId }, data: { status: "ready" } });
});

export interface SeedStoryMemoOptions {
  readonly fileUploadId: string;
  readonly status: VoiceMemoStatus;
  readonly senderMemberId?: string;
  readonly teamId?: string;
  readonly commentId?: string;
  readonly memberChatMessageId?: string;
}

export const seedStoryMemo = Effect.fn("test.stories.seedMemo")(function* ({
  fileUploadId,
  status,
  senderMemberId = BRUNO_MEMBER_ID,
  teamId,
  commentId,
  memberChatMessageId,
}: SeedStoryMemoOptions) {
  const db = yield* PrismaService;

  yield* db.fileUpload.create({
    data: {
      id: fileUploadId,
      fileName: "memo.webm",
      mimeType: "audio/webm",
      fileSize: 48_000,
      memberId: senderMemberId,
      bucket: "test",
      objectUrl: `https://files.example.com/${fileUploadId}.webm`,
      status: "Uploaded",
    },
  });

  const memo = yield* db.voiceMemo.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      fileUploadId,
      teamId: teamId ?? null,
      commentId: commentId ?? null,
      memberChatMessageId: memberChatMessageId ?? null,
      senderMemberId,
      durationMs: MEMO_DURATION_MS,
      status,
    },
    select: { id: true },
  });

  yield* speakStoryMemo(memo.id).pipe(Effect.when(() => status === "ready"));

  return memo.id;
});
