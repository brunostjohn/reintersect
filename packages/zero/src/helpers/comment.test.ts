import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL, validParagraphContent } from "#__test__/index";
import { builder } from "#builder";
import { commentReactions, myCommentSub } from "#helpers/index";

describe("commentReactions", () => {
  it.effect(
    "should include reaction chain: createdByTeamMember -> member -> user",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPostComment.related("reactions", commentReactions).limit(10),
        );

        const commentWithReactions = result.find((c) => c.reactions && c.reactions.length > 0);
        expect(commentWithReactions).toBeDefined();

        if (commentWithReactions && commentWithReactions.reactions.length > 0) {
          const [firstReaction] = commentWithReactions.reactions;
          expect(firstReaction?.createdByTeamMember).toBeDefined();
          expect(firstReaction?.createdByTeamMember?.member).toBeDefined();
          expect(firstReaction?.createdByTeamMember?.member?.user).toBeDefined();
        }
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("myCommentSub", () => {
  const brunoCtx = { memberId: BRUNO_MEMBER_ID };

  it.effect(
    "returns the member's thread subscription in each of their circles",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const comments = yield* Effect.all(
          [ALL_HANDS_TEAM_ID, FRENS_TEAM_ID].map((teamId) =>
            Effect.gen(function* () {
              const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
                where: { teamId },
              });
              const comment = yield* db.teamMessageBoardPostComment.create({
                data: {
                  id: createId(),
                  postId: post.id,
                  authorId: BRUNO_MEMBER_ID,
                  content: validParagraphContent,
                },
              });
              const membership = yield* db.teamMember.findUniqueOrThrow({
                where: { teamId_memberId: { teamId, memberId: BRUNO_MEMBER_ID } },
              });
              const subscriber = yield* db.teamMessageBoardPostCommentThreadSubscriber.upsert({
                where: {
                  commentId_teamMemberId: { commentId: comment.id, teamMemberId: membership.id },
                },
                create: { id: createId(), commentId: comment.id, teamMemberId: membership.id },
                update: {},
              });

              return { comment, subscriber };
            }),
          ),
        );
        const result = yield* runZQL(
          builder.teamMessageBoardPostComment
            .where(
              "id",
              "IN",
              comments.map(({ comment }) => comment.id),
            )
            .related("subscribers", myCommentSub(brunoCtx)),
        );

        expect(result).toHaveLength(2);
        for (const { comment, subscriber } of comments) {
          expect(result.find(({ id }) => id === comment.id)?.subscribers?.id).toBe(subscriber.id);
        }
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
