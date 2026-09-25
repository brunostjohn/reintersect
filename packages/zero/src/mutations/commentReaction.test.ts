import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  appStreamActorId,
  createAllDbsLayer,
  runMutator,
  seedAppConversation,
  seedAppStream,
  validParagraphContent,
} from "#__test__/index";
import { AlreadyExistsException } from "#effect/errors";
import { commentReactionClientMutators } from "#mutations/index";

describe("[zero.client] commentReaction.create", () => {
  it.effect(
    "should create a reaction on an accessible comment",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const reactionId = createId();

        // Create a comment on testPostId(0) which is in the frens team
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(0),
            authorId: BRUNO_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        const mutatorResult = yield* runMutator(commentReactionClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: reactionId,
            commentId: comment.id,
            emoji: "👍",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdReaction = yield* db.teamMessageBoardPostCommentReaction
          .findFirst({
            where: { id: reactionId },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdReaction.commentId).toBe(comment.id);
        expect(createdReaction.emoji).toBe("👍");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to create duplicate reaction",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Create a comment
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(1),
            authorId: BRUNO_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        // Get Bruno's team member in frens team
        const teamMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              teamId: FRENS_TEAM_ID,
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        // Create existing reaction
        yield* db.teamMessageBoardPostCommentReaction.create({
          data: {
            commentId: comment.id,
            emoji: "🎉",
            createdByTeamMemberId: teamMember.id,
          },
        });

        const mutatorResult = yield* runMutator(commentReactionClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            commentId: comment.id,
            emoji: "🎉",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new AlreadyExistsException({
              message: "Reaction already exists",
              entityName: "commentReaction",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to create reaction on inaccessible comment",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Create a comment on a post in frens team
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(2),
            authorId: BRUNO_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        // Fabia is not in frens team
        const mutatorResult = yield* runMutator(commentReactionClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            commentId: comment.id,
            emoji: "👍",
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] commentReaction.delete", () => {
  it.effect(
    "should delete own reaction",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Create a comment
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(3),
            authorId: BRUNO_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        // Get Bruno's team member in frens team
        const teamMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              teamId: FRENS_TEAM_ID,
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        // Create a reaction to delete
        const reaction = yield* db.teamMessageBoardPostCommentReaction.create({
          data: {
            commentId: comment.id,
            emoji: "🔥",
            createdByTeamMemberId: teamMember.id,
          },
        });

        const mutatorResult = yield* runMutator(commentReactionClientMutators.delete, {
          args: {
            commentId: comment.id,
            emoji: "🔥",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const deletedReaction = yield* db.teamMessageBoardPostCommentReaction
          .findFirst({
            where: { id: reaction.id },
          })
          .pipe(Effect.map(Option.fromNullable));

        expect(deletedReaction.pipe(Option.isNone)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to delete another member's reaction",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Create a comment
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(4),
            authorId: BRUNO_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        // Get Bruno's team member in frens team
        const brunoTeamMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              teamId: FRENS_TEAM_ID,
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        // Create Bruno's reaction
        yield* db.teamMessageBoardPostCommentReaction.create({
          data: {
            commentId: comment.id,
            emoji: "❤️",
            createdByTeamMemberId: brunoTeamMember.id,
          },
        });

        // Austin is also in frens team, but should not be able to delete Bruno's reaction
        const mutatorResult = yield* runMutator(commentReactionClientMutators.delete, {
          args: {
            commentId: comment.id,
            emoji: "❤️",
          },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        // The mutation queries for reactions created by the current user's team member,
        // so when Austin tries to delete Bruno's reaction, the query won't find it
        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] commentReaction on an unpromoted app conversation", () => {
  it.effect(
    "reacts to an app-authored reply without promoting or writing feed activity",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const ctx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: new Date(Date.now() - 60_000),
        });
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: { postId, authorId: appStreamActorId(streamId), content: validParagraphContent },
        });
        const teamBefore = yield* db.team.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });
        const reactionId = createId();

        const created = yield* runMutator(commentReactionClientMutators.create, {
          args: { createdAt: Date.now(), id: reactionId, commentId: comment.id, emoji: "👀" },
          ctx,
        }).pipe(Effect.exit);
        const reaction = yield* db.teamMessageBoardPostCommentReaction.findUnique({
          where: { id: reactionId },
        });
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const feedEvents = yield* db.teamMessageBoardEvent.count({ where: { postId } });
        const activities = yield* db.teamMessageBoardActivity.count({ where: { postId } });
        const unread = yield* db.teamMessageBoardPostSubscriber.count({
          where: { postId, hasUnreadActivity: true },
        });
        const teamAfter = yield* db.team.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });

        expect(created).toStrictEqual(Exit.succeed(undefined));
        expect(reaction).toMatchObject({ commentId: comment.id, emoji: "👀" });
        expect(post).toMatchObject({ promotedAt: null, promotedByMemberId: null });
        expect({ feedEvents, activities, unread }).toStrictEqual({
          feedEvents: 0,
          activities: 0,
          unread: 0,
        });
        expect(teamAfter).toMatchObject({
          postCount: teamBefore.postCount,
          eventCount: teamBefore.eventCount,
          latestActivityId: teamBefore.latestActivityId,
        });

        const deleted = yield* runMutator(commentReactionClientMutators.delete, {
          args: { commentId: comment.id, emoji: "👀" },
          ctx,
        }).pipe(Effect.exit);

        expect(deleted).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.teamMessageBoardPostCommentReaction.count({ where: { commentId: comment.id } }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
