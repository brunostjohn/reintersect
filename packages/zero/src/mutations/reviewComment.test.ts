import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Array, Effect, Exit } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  runMutator,
  seedConversation,
} from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { REVIEW_COMMENT_LIMIT, reviewCommentClientMutators } from "#mutations/reviewComment";

interface AddCommentOptions {
  conversationId: string;
  ctx?: typeof brunoContext;
  id?: string;
  body?: string;
}

const addComment = ({
  conversationId,
  ctx = brunoContext,
  id = createId(),
  body = "  Drop this export.  ",
}: AddCommentOptions) =>
  runMutator(reviewCommentClientMutators.add, {
    args: {
      id,
      conversationId,
      path: "src/index.ts",
      side: "additions",
      startLine: 9,
      endLine: 4,
      excerpt: ["export {};"],
      body,
    },
    ctx,
  }).pipe(Effect.exit);

const commentsOf = (memberId: string, conversationId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.memberAgentConversationReviewComment.findMany({
      where: { memberId, conversationId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  });

const brunoConversation = seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(0) });

describe("[zero.client] reviewComment", () => {
  it.effect(
    "keeps a trimmed comment for its author and ignores a replayed id",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;
        const id = createId();

        expect(yield* addComment({ conversationId, id })).toStrictEqual(Exit.succeed(undefined));
        expect(yield* addComment({ conversationId, id, body: "Replayed." })).toStrictEqual(
          Exit.succeed(undefined),
        );

        expect(yield* commentsOf(BRUNO_MEMBER_ID, conversationId)).toMatchObject([
          {
            id,
            path: "src/index.ts",
            side: "additions",
            startLine: 9,
            endLine: 9,
            excerpt: ["export {};"],
            body: "Drop this export.",
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "is only for people who can write to the conversation, and stays private to each of them",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;
        const notAllowed = Exit.fail(
          new NotAllowedException({
            message: "You can't comment on changes in this conversation.",
          }),
        );

        expect(yield* addComment({ conversationId, ctx: fabiaContext })).toStrictEqual(notAllowed);

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });

        expect(yield* addComment({ conversationId, ctx: fabiaContext })).toStrictEqual(notAllowed);

        const db = yield* PrismaService;

        yield* db.sharedMemberToMemberAgentConversation.updateMany({
          where: { conversationId, memberId: FABIA_MEMBER_ID },
          data: { permission: "readWrite" },
        });

        expect(yield* addComment({ conversationId, ctx: fabiaContext })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(yield* commentsOf(FABIA_MEMBER_ID, conversationId)).toHaveLength(1);
        expect(yield* commentsOf(BRUNO_MEMBER_ID, conversationId)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    `stops at ${REVIEW_COMMENT_LIMIT} unsent comments per member and conversation`,
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;

        yield* Effect.forEach(Array.range(1, REVIEW_COMMENT_LIMIT), () =>
          addComment({ conversationId }),
        );

        expect(yield* addComment({ conversationId })).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: `You can keep up to ${REVIEW_COMMENT_LIMIT} unsent comments here.`,
            }),
          ),
        );
        expect(yield* commentsOf(BRUNO_MEMBER_ID, conversationId)).toHaveLength(
          REVIEW_COMMENT_LIMIT,
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "lets the author edit and remove their own comments and nobody else's",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* brunoConversation;
        const [kept, edited, removed] = [createId(), createId(), createId()];

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID });
        yield* Effect.forEach([kept, edited, removed], (id) => addComment({ conversationId, id }));

        yield* runMutator(reviewCommentClientMutators.edit, {
          args: { id: edited, body: "  Rename it instead.  " },
          ctx: brunoContext,
        });
        yield* runMutator(reviewCommentClientMutators.edit, {
          args: { id: kept, body: "Not yours." },
          ctx: fabiaContext,
        });
        yield* runMutator(reviewCommentClientMutators.remove, {
          args: { ids: [kept, edited] },
          ctx: fabiaContext,
        });
        yield* runMutator(reviewCommentClientMutators.remove, {
          args: { ids: [removed, createId()] },
          ctx: brunoContext,
        });

        const comments = yield* commentsOf(BRUNO_MEMBER_ID, conversationId);

        expect(comments.map(({ id, body }) => [id, body])).toStrictEqual([
          [kept, "Drop this export."],
          [edited, "Rename it instead."],
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
