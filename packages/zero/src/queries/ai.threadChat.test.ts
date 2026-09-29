import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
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

const seedThreadRoot = Effect.fn("test.seedThreadRoot")(function* () {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostComment.create({
    data: {
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      authorId: FABIA_MEMBER_ID,
      content: { type: "doc", content: [] },
    },
  });
});

interface SeedChatOptions {
  readonly threadRootId: string;
  readonly purpose: "chat" | "execute";
  readonly deletedAt?: Date;
}

const seedChat = Effect.fn("test.seedThreadChat")(function* ({
  threadRootId,
  purpose,
  deletedAt,
}: SeedChatOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      purpose,
      title: "Billing migration rollout",
      initiatedFromPostId: ALL_HANDS_DISCUSSION_POST_ID,
      initiatedFromReplyId: threadRootId,
      deletedAt,
      sharedWithCircles: { create: { teamId: ALL_HANDS_TEAM_ID, permission: "readWrite" } },
    },
  });

  return id;
});

describe("ai.threadChat", () => {
  it.effect(
    "finds the chat a thread moved into for a circle member",
    Effect.fn(
      function* () {
        const root = yield* seedThreadRoot();
        const chatId = yield* seedChat({ threadRootId: root.id, purpose: "chat" });

        const chat = yield* runZQL(
          aiQueries.threadChat.fn({ args: { replyId: root.id }, ctx: FABIA_CTX }),
        );

        expect(chat?.id).toBe(chatId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "ignores runs, deleted chats, other threads and viewers outside the circle",
    Effect.fn(
      function* () {
        const root = yield* seedThreadRoot();
        const otherRoot = yield* seedThreadRoot();
        yield* seedChat({ threadRootId: root.id, purpose: "execute" });
        yield* seedChat({ threadRootId: root.id, purpose: "chat", deletedAt: new Date() });
        const otherChatId = yield* seedChat({ threadRootId: otherRoot.id, purpose: "chat" });

        const none = yield* runZQL(
          aiQueries.threadChat.fn({ args: { replyId: root.id }, ctx: FABIA_CTX }),
        );
        const hidden = yield* runZQL(
          aiQueries.threadChat.fn({ args: { replyId: otherRoot.id }, ctx: OUTSIDER_CTX }),
        );
        const visible = yield* runZQL(
          aiQueries.threadChat.fn({ args: { replyId: otherRoot.id }, ctx: FABIA_CTX }),
        );

        expect(none).toBeUndefined();
        expect(hidden).toBeUndefined();
        expect(visible?.id).toBe(otherChatId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
