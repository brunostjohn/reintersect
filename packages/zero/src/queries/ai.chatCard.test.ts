import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  BRUNO_RE_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { aiQueries } from "#queries/ai";

const FABIA_CTX = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };
const OUTSIDER_CTX = {
  memberId: BRUNO_RE_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_RE_USER_ID,
};

const at = (minutes: number) => new Date(Date.UTC(2027, 0, 1, 0, minutes));

interface SeedChatOptions {
  readonly purpose: "chat" | "execute";
  readonly deletedAt?: Date;
}

const seedChat = Effect.fn("test.seedChat")(function* ({ purpose, deletedAt }: SeedChatOptions) {
  const db = yield* PrismaService;
  const id = createId();

  const threadRoot = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      authorId: FABIA_MEMBER_ID,
      content: { type: "doc", content: [] },
    },
  });

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      purpose,
      title: "Billing migration rollout",
      initiatedFromPostId: ALL_HANDS_DISCUSSION_POST_ID,
      initiatedFromReplyId: threadRoot.id,
      lastMessageAt: at(9),
      deletedAt,
      state: { create: { messageCount: 14 } },
      sharedWithCircles: { create: { teamId: ALL_HANDS_TEAM_ID, permission: "readWrite" } },
      participants: {
        create: [
          { memberId: BRUNO_MEMBER_ID, lastParticipatedAt: at(1) },
          { memberId: FABIA_MEMBER_ID, lastParticipatedAt: at(4) },
          { memberId: AUSTIN_MEMBER_ID, lastParticipatedAt: at(3) },
          { memberId: BRUNO_RE_MEMBER_ID, lastParticipatedAt: at(2) },
        ],
      },
      summaries: {
        create: [
          { summary: "Old summary", createdAt: at(1) },
          { summary: "Picking the EU freeze window.", createdAt: at(5) },
          { summary: "Removed summary", createdAt: at(6), deletedAt: at(7) },
        ],
      },
    },
  });

  return { id, threadRootId: threadRoot.id };
});

describe("ai.chatCard", () => {
  it.effect(
    "returns a circle shared chat with its owner, three latest participants, and live summary",
    Effect.fn(
      function* () {
        const { id, threadRootId } = yield* seedChat({ purpose: "chat" });

        const card = yield* runZQL(aiQueries.chatCard.fn({ args: { id }, ctx: FABIA_CTX }));

        expect(card).toMatchObject({
          id,
          title: "Billing migration rollout",
          lastMessageAt: at(9).getTime(),
          initiatedFromReplyId: threadRootId,
        });
        expect(card?.state).toMatchObject({
          messageCount: 14,
          ongoingStreamId: null,
          generationRequestedAt: null,
        });
        expect(card?.member?.id).toBe(BRUNO_MEMBER_ID);
        expect(card?.member?.user?.id).toBeDefined();
        expect(card?.participants.map(({ memberId }) => memberId)).toStrictEqual([
          FABIA_MEMBER_ID,
          AUSTIN_MEMBER_ID,
          BRUNO_RE_MEMBER_ID,
        ]);
        expect(card?.participants.every(({ member }) => member?.user !== undefined)).toBe(true);
        expect(card?.summaries.map(({ summary }) => summary)).toStrictEqual([
          "Picking the EU freeze window.",
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "hides the chat from someone outside the circle, a deleted chat, and a non chat conversation",
    Effect.fn(
      function* () {
        const chat = yield* seedChat({ purpose: "chat" });
        const deleted = yield* seedChat({ purpose: "chat", deletedAt: at(10) });
        const run = yield* seedChat({ purpose: "execute" });

        const outsider = yield* runZQL(
          aiQueries.chatCard.fn({ args: { id: chat.id }, ctx: OUTSIDER_CTX }),
        );
        const removed = yield* runZQL(
          aiQueries.chatCard.fn({ args: { id: deleted.id }, ctx: FABIA_CTX }),
        );
        const execute = yield* runZQL(
          aiQueries.chatCard.fn({ args: { id: run.id }, ctx: FABIA_CTX }),
        );

        expect(outsider).toBeUndefined();
        expect(removed).toBeUndefined();
        expect(execute).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
