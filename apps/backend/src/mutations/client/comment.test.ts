// @ts-expect-error: vitest exists at runtime
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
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
import { createAllDbsLayer, runMutator } from "@/__test__";
import { commentClientMutators } from "@/mutations/client/comment";

describe("[zero.client] comment.delete", () => {
  it.effect(
    "should successfully delete comments that the user has access to",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(0),
            authorId: BRUNO_MEMBER_ID,
            content: {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Test commesnt" }],
                },
              ],
            },
          },
        });

        const mutatorResult = yield* runMutator(commentClientMutators.delete, {
          args: { id: comment.id },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const foundComment = yield* db.teamMessageBoardPostComment
          .findFirst({
            where: {
              id: comment.id,
            },
          })
          .pipe(Effect.map(Option.fromNullable));

        expect(foundComment.pipe(Option.isNone)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to delete comments that the user does not have access to",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(0),
            authorId: BRUNO_MEMBER_ID,
            content: {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Test commesnt" }],
                },
              ],
            },
          },
        });

        const mutatorResult = yield* runMutator(commentClientMutators.delete, {
          args: { id: comment.id },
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

describe("[zero.client] comment.create", () => {
  it.effect(
    "should create a comment on an accessible post",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const commentId = createId();

        const content = {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Test comment content" }],
            },
          ],
        };

        const mutatorResult = yield* runMutator(commentClientMutators.create, {
          args: {
            id: commentId,
            postId: testPostId(0),
            content,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdComment = yield* db.teamMessageBoardPostComment
          .findFirst({
            where: { id: commentId },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdComment.postId).toBe(testPostId(0));
        expect(createdComment.authorId).toBe(BRUNO_MEMBER_ID);
        expect(createdComment.content).toEqual(content);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should create a post subscriber when creating a comment",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const commentId = createId();

        const mutatorResult = yield* runMutator(commentClientMutators.create, {
          args: {
            id: commentId,
            postId: testPostId(5),
            content: { type: "doc", content: [] },
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        // Check that a subscriber was created
        const subscriber = yield* db.teamMessageBoardPostSubscriber
          .findFirst({
            where: {
              postId: testPostId(5),
              teamMember: {
                memberId: BRUNO_MEMBER_ID,
              },
            },
          })
          .pipe(Effect.map(Option.fromNullable));

        expect(subscriber.pipe(Option.isSome)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not create duplicate post subscriber when already subscribed",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Get Bruno's team member in frens team
        const teamMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              teamId: FRENS_TEAM_ID,
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        // Create an existing subscriber for this post
        const existingSubscriber = yield* db.teamMessageBoardPostSubscriber.create({
          data: {
            postId: testPostId(7),
            teamMemberId: teamMember.id,
            receiveNotifications: true,
          },
        });

        // Create a comment on the same post
        const commentId = createId();
        const mutatorResult = yield* runMutator(commentClientMutators.create, {
          args: {
            id: commentId,
            postId: testPostId(7),
            content: { type: "doc", content: [] },
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        // Check that no duplicate subscriber was created
        const subscribers = yield* db.teamMessageBoardPostSubscriber.findMany({
          where: {
            postId: testPostId(7),
            teamMember: {
              memberId: BRUNO_MEMBER_ID,
            },
          },
        });

        expect(subscribers).toHaveLength(1);
        expect(subscribers[0].id).toBe(existingSubscriber.id);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should create a reply comment and subscribe to thread",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // First create a parent comment
        const parentComment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(6),
            authorId: BRUNO_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        const replyId = createId();

        const mutatorResult = yield* runMutator(commentClientMutators.create, {
          args: {
            id: replyId,
            postId: testPostId(6),
            content: { type: "doc", content: [] },
            repliesToId: parentComment.id,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdReply = yield* db.teamMessageBoardPostComment
          .findFirst({
            where: { id: replyId },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdReply.repliesToId).toBe(parentComment.id);

        // Check thread subscriber was created
        const threadSubscriber = yield* db.teamMessageBoardPostCommentThreadSubscriber
          .findFirst({
            where: {
              commentId: parentComment.id,
              teamMember: {
                memberId: BRUNO_MEMBER_ID,
              },
            },
          })
          .pipe(Effect.map(Option.fromNullable));

        expect(threadSubscriber.pipe(Option.isSome)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to create comment when user has no team membership",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const commentId = createId();

        // Create a new user who is not in any team
        const newUser = yield* db.user.create({
          data: {
            id: "test-user-no-team",
            name: "No Team",
            email: "noTeam@test.com",
            emailVerified: true,
            firstName: "No",
            lastName: "Team",
          },
        });

        const newMember = yield* db.member.create({
          data: {
            id: "test-member-no-team",
            userId: newUser.id,
            organizationId: REINTERSECT_ORG_ID,
            role: "member",
          },
        });

        // User with no team membership should fail
        const mutatorResult = yield* runMutator(commentClientMutators.create, {
          args: {
            id: commentId,
            postId: testPostId(0),
            content: { type: "doc", content: [] },
          },
          ctx: {
            memberId: newMember.id,
            orgId: REINTERSECT_ORG_ID,
            userId: newUser.id,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
