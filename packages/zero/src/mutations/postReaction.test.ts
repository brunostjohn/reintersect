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
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator, seedAppConversation, seedAppStream } from "#__test__/index";
import { AlreadyExistsException } from "#effect/errors";
import { postReactionClientMutators } from "#mutations/index";

describe("[zero.client] postReaction.create", () => {
  it.effect(
    "should create a reaction on an accessible post",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const reactionId = createId();

        // Bruno is in the frens team where testPostId(0) exists
        const mutatorResult = yield* runMutator(postReactionClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: reactionId,
            postId: testPostId(0),
            emoji: "👍",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdReaction = yield* db.teamMessageBoardPostReaction
          .findFirst({
            where: { id: reactionId },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdReaction.postId).toBe(testPostId(0));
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

        // Get Bruno's team member in frens team
        const teamMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              teamId: "cmdofvr28000rslkayemretc8", // FRENS_TEAM_ID
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        // Create existing reaction
        yield* db.teamMessageBoardPostReaction.create({
          data: {
            postId: testPostId(1),
            emoji: "🎉",
            createdByTeamMemberId: teamMember.id,
          },
        });

        const mutatorResult = yield* runMutator(postReactionClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            postId: testPostId(1),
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
              entityName: "postReaction",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to create reaction on inaccessible post",
    Effect.fn(
      function* () {
        // Fabia is not in frens team
        const mutatorResult = yield* runMutator(postReactionClientMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            postId: testPostId(0),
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

describe("[zero.client] postReaction.delete", () => {
  it.effect(
    "should delete own reaction",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Get Bruno's team member in frens team
        const teamMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              teamId: "cmdofvr28000rslkayemretc8", // FRENS_TEAM_ID
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        // Create a reaction to delete
        const reaction = yield* db.teamMessageBoardPostReaction.create({
          data: {
            postId: testPostId(2),
            emoji: "🔥",
            createdByTeamMemberId: teamMember.id,
          },
        });

        const mutatorResult = yield* runMutator(postReactionClientMutators.delete, {
          args: {
            postId: testPostId(2),
            emoji: "🔥",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const deletedReaction = yield* db.teamMessageBoardPostReaction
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

        // Get Bruno's team member in frens team
        const brunoTeamMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              teamId: "cmdofvr28000rslkayemretc8", // FRENS_TEAM_ID
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        // Create Bruno's reaction
        yield* db.teamMessageBoardPostReaction.create({
          data: {
            postId: testPostId(3),
            emoji: "❤️",
            createdByTeamMemberId: brunoTeamMember.id,
          },
        });

        // Austin is also in frens team, but should not be able to delete Bruno's reaction
        const mutatorResult = yield* runMutator(postReactionClientMutators.delete, {
          args: {
            postId: testPostId(3),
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

describe("[zero.client] postReaction on an unpromoted app conversation", () => {
  it.effect(
    "adds and removes a reaction without promoting or writing feed activity",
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
        const teamBefore = yield* db.team.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });
        const reactionId = createId();

        const created = yield* runMutator(postReactionClientMutators.create, {
          args: { createdAt: Date.now(), id: reactionId, postId, emoji: "👍" },
          ctx,
        }).pipe(Effect.exit);
        const reaction = yield* db.teamMessageBoardPostReaction.findUnique({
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
        expect(reaction).toMatchObject({ postId, emoji: "👍" });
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

        const deleted = yield* runMutator(postReactionClientMutators.delete, {
          args: { postId, emoji: "👍" },
          ctx,
        }).pipe(Effect.exit);
        const postAfterDelete = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: postId },
        });

        expect(deleted).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.teamMessageBoardPostReaction.count({ where: { postId } })).toBe(0);
        expect(postAfterDelete.promotedAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
