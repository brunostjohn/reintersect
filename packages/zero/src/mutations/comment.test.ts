import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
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
import { buildSortPath, createUlid } from "@reintersect/database/ulid";
import { createTextAnchor, projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
import { commentClientMutators, postClientMutators } from "#mutations/index";

const brunoCtx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const anchorTestDoc = (...paragraphs: ReadonlyArray<string>) => ({
  type: "doc",
  content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
});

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
    "should reject a repeated delete without decrementing counters again",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(0),
            authorId: BRUNO_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });
        const mutation = {
          args: { id: comment.id },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        };

        yield* runMutator(commentClientMutators.delete, mutation);

        const afterFirst = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
          where: { id: testPostId(0) },
        });
        const repeated = yield* runMutator(commentClientMutators.delete, mutation).pipe(
          Effect.exit,
        );
        const afterRepeated = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
          where: { id: testPostId(0) },
        });

        expect(repeated).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(afterRepeated.commentCount).toBe(afterFirst.commentCount);
        expect(afterRepeated.eventCount).toBe(afterFirst.eventCount);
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
        const createdAt = Date.now();
        const eventId = createUlid(createdAt);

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
            createdAt,
            eventId,
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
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

        const activity = yield* db.teamMessageBoardActivity.findUniqueOrThrow({
          where: { id: eventId },
        });
        expect(activity).toMatchObject({
          actorId: BRUNO_MEMBER_ID,
          postId: testPostId(0),
          teamId: FRENS_TEAM_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should subscribe a top-level commenter to the post and their new thread",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const commentId = createId();

        const mutatorResult = yield* runMutator(commentClientMutators.create, {
          args: {
            createdAt: Date.now(),
            eventId: createUlid(Date.now()),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: commentId,
            postId: testPostId(5),
            content: validParagraphContent,
          },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const postSubscribers = yield* db.teamMessageBoardPostSubscriber.findMany({
          where: {
            postId: testPostId(5),
            teamMember: {
              memberId: AUSTIN_MEMBER_ID,
            },
          },
        });
        const threadSubscribers = yield* db.teamMessageBoardPostCommentThreadSubscriber.findMany({
          where: {
            commentId,
            teamMember: {
              memberId: AUSTIN_MEMBER_ID,
            },
          },
        });

        expect(postSubscribers).toHaveLength(1);
        expect(postSubscribers[0]?.notificationPreference).toBe("following");
        expect(threadSubscribers).toHaveLength(1);
        expect(threadSubscribers[0]?.notificationsMuted).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not duplicate already-enabled post and thread subscriptions",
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
            notificationPreference: "following",
          },
        });

        const parentComment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(7),
            authorId: BRUNO_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });
        const existingThreadSubscriber =
          yield* db.teamMessageBoardPostCommentThreadSubscriber.create({
            data: {
              commentId: parentComment.id,
              teamMemberId: teamMember.id,
              notificationsMuted: false,
            },
          });

        // Create a subreply on the same post and thread
        const commentId = createId();
        const mutatorResult = yield* runMutator(commentClientMutators.create, {
          args: {
            createdAt: Date.now(),
            eventId: createUlid(Date.now()),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: commentId,
            postId: testPostId(7),
            content: validParagraphContent,
            repliesToId: parentComment.id,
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
        const threadSubscribers = yield* db.teamMessageBoardPostCommentThreadSubscriber.findMany({
          where: {
            commentId: parentComment.id,
            teamMember: {
              memberId: BRUNO_MEMBER_ID,
            },
          },
        });

        expect(subscribers).toHaveLength(1);
        expect(subscribers[0].id).toBe(existingSubscriber.id);
        expect(subscribers[0].notificationPreference).toBe("following");
        expect(threadSubscribers).toHaveLength(1);
        expect(threadSubscribers[0]?.id).toBe(existingThreadSubscriber.id);
        expect(threadSubscribers[0]?.notificationsMuted).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should subscribe a subreply author to the post and top-level thread",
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
            createdAt: Date.now(),
            eventId: createUlid(Date.now()),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: replyId,
            postId: testPostId(6),
            content: validParagraphContent,
            repliesToId: parentComment.id,
          },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdReply = yield* db.teamMessageBoardPostComment
          .findFirst({
            where: { id: replyId },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdReply.repliesToId).toBe(parentComment.id);

        const postSubscribers = yield* db.teamMessageBoardPostSubscriber.findMany({
          where: {
            postId: testPostId(6),
            teamMember: {
              memberId: AUSTIN_MEMBER_ID,
            },
          },
        });
        const threadSubscribers = yield* db.teamMessageBoardPostCommentThreadSubscriber.findMany({
          where: {
            commentId: parentComment.id,
            teamMember: {
              memberId: AUSTIN_MEMBER_ID,
            },
          },
        });

        expect(postSubscribers).toHaveLength(1);
        expect(postSubscribers[0]?.notificationPreference).toBe("following");
        expect(threadSubscribers).toHaveLength(1);
        expect(threadSubscribers[0]?.notificationsMuted).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should promote a neutral post row when its member replies",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(5);
        const teamMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: AUSTIN_MEMBER_ID,
              team: { posts: { some: { id: postId } } },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));
        const existingSubscriber = yield* db.teamMessageBoardPostSubscriber.create({
          data: {
            postId,
            teamMemberId: teamMember.id,
            notificationPreference: "default",
          },
        });

        yield* runMutator(commentClientMutators.create, {
          args: {
            createdAt: Date.now(),
            eventId: createUlid(Date.now()),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: createId(),
            postId,
            content: validParagraphContent,
          },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        });

        const updatedSubscriber = yield* db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
          where: { id: existingSubscriber.id },
        });

        expect(updatedSubscriber.notificationPreference).toBe("following");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should preserve explicit post and thread mutes when creating a subreply",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(8);
        const ctx = {
          memberId: AUSTIN_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: AUSTIN_USER_ID,
        };

        const topLevelComment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId,
            authorId: BRUNO_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });
        const existingSubreply = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId,
            authorId: BRUNO_MEMBER_ID,
            repliesToId: topLevelComment.id,
            content: { type: "doc", content: [] },
          },
        });
        const topLevelActivityId = createUlid(Date.now());
        const subreplyActivityId = createUlid(Date.now() + 1);

        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: topLevelActivityId,
            replyId: topLevelComment.id,
            rootPostId: postId,
            sortPath: topLevelActivityId,
          },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: subreplyActivityId,
            parentId: topLevelActivityId,
            replyId: existingSubreply.id,
            rootPostId: postId,
            sortPath: buildSortPath(topLevelActivityId, subreplyActivityId),
          },
        });

        yield* runMutator(commentClientMutators.markManyAsRead, {
          args: {
            postId,
            post: { seenReplyId: topLevelComment.id, subscriberId: createId() },
            threads: [
              {
                commentId: topLevelComment.id,
                seenSubreplyId: existingSubreply.id,
                subscriberId: createId(),
              },
            ],
          },
          ctx,
        });
        yield* runMutator(postClientMutators.setNotificationPreference, {
          args: {
            id: createId(),
            postId,
            notificationPreference: "muted",
          },
          ctx,
        });
        yield* runMutator(commentClientMutators.setNotificationMute, {
          args: {
            commentId: topLevelComment.id,
            id: createId(),
            notificationsMuted: true,
          },
          ctx,
        });

        const postSubscriberBefore = yield* db.teamMessageBoardPostSubscriber
          .findFirst({
            where: {
              postId,
              teamMember: { memberId: AUSTIN_MEMBER_ID },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));
        const threadSubscriberBefore = yield* db.teamMessageBoardPostCommentThreadSubscriber
          .findFirst({
            where: {
              commentId: topLevelComment.id,
              teamMember: { memberId: AUSTIN_MEMBER_ID },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(postSubscriberBefore).toMatchObject({
          notificationPreference: "muted",
        });
        expect(postSubscriberBefore.lastSeenReplyId).toBe(topLevelComment.id);
        expect(threadSubscriberBefore).toMatchObject({
          notificationsMuted: true,
        });
        expect(threadSubscriberBefore.lastSeenSubreplyId).toBe(existingSubreply.id);

        const newSubreplyId = createId();
        yield* runMutator(commentClientMutators.create, {
          args: {
            createdAt: Date.now(),
            eventId: createUlid(Date.now()),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: newSubreplyId,
            postId,
            content: validParagraphContent,
            repliesToId: topLevelComment.id,
          },
          ctx,
        });

        const postSubscribersAfter = yield* db.teamMessageBoardPostSubscriber.findMany({
          where: {
            postId,
            teamMember: { memberId: AUSTIN_MEMBER_ID },
          },
        });
        const threadSubscribersAfter =
          yield* db.teamMessageBoardPostCommentThreadSubscriber.findMany({
            where: {
              commentId: topLevelComment.id,
              teamMember: { memberId: AUSTIN_MEMBER_ID },
            },
          });
        const createdSubreply = yield* db.teamMessageBoardPostComment
          .findUnique({ where: { id: newSubreplyId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(postSubscribersAfter).toHaveLength(1);
        expect(postSubscribersAfter[0]).toMatchObject({
          id: postSubscriberBefore.id,
          notificationPreference: "muted",
          lastSeenReplyId: postSubscriberBefore.lastSeenReplyId,
          lastSeenReplyTime: postSubscriberBefore.lastSeenReplyTime,
        });
        expect(threadSubscribersAfter).toHaveLength(1);
        expect(threadSubscribersAfter[0]).toMatchObject({
          id: threadSubscriberBefore.id,
          notificationsMuted: true,
          lastSeenSubreplyId: threadSubscriberBefore.lastSeenSubreplyId,
          lastSeenSubreplyTime: threadSubscriberBefore.lastSeenSubreplyTime,
        });
        expect(createdSubreply).toMatchObject({
          authorId: AUSTIN_MEMBER_ID,
          repliesToId: topLevelComment.id,
        });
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
        yield* db.actor.create({
          data: { id: newMember.id, kind: "member", memberId: newMember.id },
        });

        // User with no team membership should fail
        const mutatorResult = yield* runMutator(commentClientMutators.create, {
          args: {
            createdAt: Date.now(),
            eventId: createUlid(Date.now()),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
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

describe("[zero.client] comment.edit", () => {
  it.effect(
    "should reject edits after circle membership is disabled",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(24),
            authorId: BRUNO_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });

        yield* db.teamMember.updateMany({
          where: { teamId: FRENS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          data: { disabled: true },
        });

        const result = yield* runMutator(commentClientMutators.edit, {
          args: { id: comment.id, content: { type: "doc", content: [] } },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should edit a comment without anchored reactions",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(24),
            authorId: BRUNO_MEMBER_ID,
            content: anchorTestDoc("Before the edit."),
          },
        });

        const result = yield* runMutator(commentClientMutators.edit, {
          args: { id: comment.id, content: anchorTestDoc("After the edit.") },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const edited = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: comment.id },
        });

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(edited.editedAt).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should remap anchored reactions when text is prepended",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const oldContent = anchorTestDoc("The important claim! Yes.");
        const oldText = projectAnchorText(oldContent);
        const exact = "important claim";
        const start = oldText.indexOf(exact);

        const comment = yield* db.teamMessageBoardPostComment.create({
          data: { postId: testPostId(24), authorId: BRUNO_MEMBER_ID, content: oldContent },
        });
        const teamMember = yield* db.teamMember
          .findFirst({ where: { teamId: FRENS_TEAM_ID, memberId: BRUNO_MEMBER_ID } })
          .pipe(Effect.andThen(Option.fromNullable));
        const reaction = yield* db.teamMessageBoardPostCommentReaction.create({
          data: {
            commentId: comment.id,
            emoji: "👍",
            createdByTeamMemberId: teamMember.id,
            anchor: createTextAnchor({ text: oldText, start, end: start + exact.length }),
          },
        });

        const result = yield* runMutator(commentClientMutators.edit, {
          args: {
            id: comment.id,
            content: anchorTestDoc("A new opening line.", "The important claim! Yes."),
          },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const remapped = yield* db.teamMessageBoardPostCommentReaction.findUniqueOrThrow({
          where: { id: reaction.id },
        });

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(remapped.anchor?.exact).toBe(exact);
        expect(remapped.anchor?.start).toBe(start + "A new opening line.\n".length);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
