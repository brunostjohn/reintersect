import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import { conversationUnits } from "./conversation.ts";
import { dmWindowUnits } from "./dm.ts";
import { MEMO_SPEAKER, MEMO_WORDS, memoContent, seedStoryMemo } from "./memoTestFixtures.ts";

const STAGED_CANARY = "staged-upload-canary";

const BASE = Date.parse("2030-03-04T09:00:00.000Z");

const at = (minutes: number) => new Date(BASE + minutes * 60_000);

const textsOf = (units: ReadonlyArray<{ readonly text: string }>) =>
  Array.join(
    Array.map(units, ({ text }) => text),
    "\n",
  );

describe("story units read voice memos", () => {
  it.effect(
    "gives a conversation unit a ready memo's words, nothing for a pending memo or a staged reply",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const spokenId = createId();
        const pendingId = createId();
        const borrowedId = createId();
        const spokenUpload = createId();
        const pendingUpload = createId();

        yield* db.teamMessageBoardPostComment.createMany({
          data: [
            {
              id: spokenId,
              postId,
              authorId: AUSTIN_MEMBER_ID,
              content: memoContent(spokenUpload, "Notes from the Acme call"),
              createdAt: at(1),
            },
            {
              id: pendingId,
              postId,
              authorId: BRUNO_MEMBER_ID,
              content: memoContent(pendingUpload),
              createdAt: at(2),
            },
            {
              id: borrowedId,
              postId,
              authorId: BRUNO_MEMBER_ID,
              content: memoContent(spokenUpload),
              createdAt: at(3),
            },
            {
              postId,
              authorId: BRUNO_MEMBER_ID,
              content: textDocument(STAGED_CANARY),
              uploadStaged: true,
              createdAt: at(4),
            },
          ],
        });
        yield* seedStoryMemo({
          fileUploadId: spokenUpload,
          status: "ready",
          senderMemberId: AUSTIN_MEMBER_ID,
          teamId: ALL_HANDS_TEAM_ID,
          commentId: spokenId,
        });
        yield* seedStoryMemo({
          fileUploadId: pendingUpload,
          status: "pending",
          teamId: ALL_HANDS_TEAM_ID,
          commentId: pendingId,
        });

        const units = yield* conversationUnits({
          organizationId: REINTERSECT_ORG_ID,
          ids: [postId],
        });
        const text = textsOf(units);

        expect(units).toHaveLength(1);
        expect(text).toContain("Notes from the Acme call");
        expect(text).toContain(`${MEMO_SPEAKER} (external): ${MEMO_WORDS}`);
        expect(text.split(MEMO_WORDS)).toHaveLength(2);
        expect(text).not.toContain("transcript pending");
        expect(text).not.toContain("Voice memo (");
        expect(text).not.toContain(spokenUpload);
        expect(text).not.toContain(STAGED_CANARY);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("gives a DM window a memo's words and leaves a staged DM out", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const askId = createId();
      const memoId = createId();
      const upload = createId();

      yield* db.memberChatMessage.createMany({
        data: [
          {
            id: askId,
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: AUSTIN_MEMBER_ID,
            content: textDocument("Can you tell me where Acme landed on the pricing floor?"),
            createdAt: at(0),
          },
          {
            id: memoId,
            fromMemberId: AUSTIN_MEMBER_ID,
            toMemberId: BRUNO_MEMBER_ID,
            content: memoContent(upload),
            createdAt: at(5),
          },
          {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: AUSTIN_MEMBER_ID,
            content: textDocument(STAGED_CANARY),
            uploadStaged: true,
            createdAt: at(6),
          },
        ],
      });
      yield* seedStoryMemo({
        fileUploadId: upload,
        status: "ready",
        senderMemberId: AUSTIN_MEMBER_ID,
        memberChatMessageId: memoId,
      });

      const { units } = yield* dmWindowUnits({
        organizationId: REINTERSECT_ORG_ID,
        pairs: [
          {
            memberAId: BRUNO_MEMBER_ID,
            memberBId: AUSTIN_MEMBER_ID,
            from: { at: at(0).getTime(), id: askId },
          },
        ],
        through: { at: BASE + 60 * 60_000, id: "" },
      });
      const text = textsOf(units);

      expect(units).toHaveLength(1);
      expect(units[0]?.draft.sourceId).toBe(askId);
      expect(text).toContain(MEMO_WORDS);
      expect(text).not.toContain(STAGED_CANARY);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
