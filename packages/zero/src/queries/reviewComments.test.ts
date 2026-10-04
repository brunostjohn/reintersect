import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  runZQL,
  seedConversation,
} from "#__test__/index";
import { reviewCommentQueries } from "#queries/reviewComments";

interface SeedCommentOptions {
  memberId: string;
  conversationId: string;
  createdAt: Date;
}

const seedComment = Effect.fn("test.seedReviewComment")(function* ({
  memberId,
  conversationId,
  createdAt,
}: SeedCommentOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversationReviewComment.create({
    data: {
      id,
      memberId,
      conversationId,
      path: "src/index.ts",
      side: "additions",
      startLine: 4,
      endLine: 4,
      excerpt: ["export {};"],
      body: "Drop this export.",
      createdAt,
    },
  });

  return id;
});

const commentsFor = (conversationId: string, ctx: typeof brunoContext) =>
  runZQL(reviewCommentQueries.forConversation.fn({ args: { conversationId }, ctx })).pipe(
    Effect.map((rows) => rows.map(({ id }) => id)),
  );

describe("reviewComments.forConversation", () => {
  it.effect(
    "returns only the caller's comments for that conversation, oldest first",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const otherConversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(1),
        });
        const second = yield* seedComment({
          memberId: BRUNO_MEMBER_ID,
          conversationId,
          createdAt: at(2),
        });
        const first = yield* seedComment({
          memberId: BRUNO_MEMBER_ID,
          conversationId,
          createdAt: at(1),
        });

        yield* seedComment({
          memberId: BRUNO_MEMBER_ID,
          conversationId: otherConversationId,
          createdAt: at(1),
        });
        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID });

        const fabiaComment = yield* seedComment({
          memberId: FABIA_MEMBER_ID,
          conversationId,
          createdAt: at(1),
        });

        expect(yield* commentsFor(conversationId, brunoContext)).toStrictEqual([first, second]);
        expect(yield* commentsFor(conversationId, fabiaContext)).toStrictEqual([fabiaComment]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing once the conversation is no longer accessible",
    () =>
      Effect.gen(function* () {
        const unsharedId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const deletedId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(1),
          deletedAt: at(2),
        });

        yield* seedComment({
          memberId: FABIA_MEMBER_ID,
          conversationId: unsharedId,
          createdAt: at(1),
        });
        yield* seedComment({
          memberId: BRUNO_MEMBER_ID,
          conversationId: deletedId,
          createdAt: at(1),
        });

        expect(yield* commentsFor(unsharedId, fabiaContext)).toStrictEqual([]);
        expect(yield* commentsFor(deletedId, brunoContext)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
