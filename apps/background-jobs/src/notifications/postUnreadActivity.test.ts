import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  ALL_HANDS_OWNER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { markPostUnreadActivity } from "#notifications/postUnreadActivity";

interface AppConversationOptions {
  promotedAt: Date | null;
}

const createAppConversation = Effect.fn("test.createAppConversation")(function* ({
  promotedAt,
}: AppConversationOptions) {
  const db = yield* PrismaService;
  const appStreamId = createId();
  const appActorId = createId();
  const postId = createId();
  const commentId = createId();
  const activityId = deterministicUlid(Date.UTC(2026, 7, 26), "app-reply");

  yield* db.teamMember.update({
    where: { id: ALL_HANDS_MEMBER_TEAM_MEMBER_ID },
    data: { notificationMode: "all" },
  });
  yield* db.appStream.create({
    data: { id: appStreamId, teamId: ALL_HANDS_TEAM_ID, name: "GitHub" },
  });
  yield* db.actor.create({ data: { id: appActorId, kind: "app", appStreamId, personaKey: "" } });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      title: {},
      content: {},
      teamId: ALL_HANDS_TEAM_ID,
      authorId: appActorId,
      appStreamId,
      promotedAt,
      promotedByMemberId: promotedAt === null ? null : BRUNO_MEMBER_ID,
    },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: { id: commentId, content: {}, postId, authorId: appActorId },
  });
  if (promotedAt !== null) {
    yield* db.teamMessageBoardPostEvent.create({
      data: { id: activityId, rootPostId: postId, sortPath: activityId, replyId: commentId },
    });
  }

  return { appActorId, commentId, postId };
});

describe("markPostUnreadActivity", () => {
  it.effect(
    "skips subscriber writes for an unpromoted app conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const { appActorId, commentId, postId } = yield* createAppConversation({
          promotedAt: null,
        });

        const result = yield* markPostUnreadActivity({
          actorId: appActorId,
          commentId,
          mentionedMemberIds: [],
        });

        expect(Option.isNone(result)).toBe(true);
        expect(yield* db.teamMessageBoardPostSubscriber.findMany({ where: { postId } })).toEqual(
          [],
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "marks unread activity for a promoted app conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const { appActorId, commentId, postId } = yield* createAppConversation({
          promotedAt: new Date(Date.UTC(2026, 7, 26)),
        });

        const result = yield* markPostUnreadActivity({
          actorId: appActorId,
          commentId,
          mentionedMemberIds: [],
        });
        const subscribers = yield* db.teamMessageBoardPostSubscriber.findMany({
          where: { postId },
          select: { teamMemberId: true, hasUnreadActivity: true },
        });

        expect(Option.isSome(result)).toBe(true);
        expect(subscribers).toContainEqual({
          teamMemberId: ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
          hasUnreadActivity: true,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "marks circle-wide and mentioned recipients without following or notifying the actor",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const postId = createId();
        const commentId = createId();
        const postEventId = deterministicUlid(Date.UTC(2026, 7, 24), "post");
        const activityId = deterministicUlid(Date.UTC(2026, 7, 25), "reply");

        yield* db.teamMember.update({
          where: { id: ALL_HANDS_MEMBER_TEAM_MEMBER_ID },
          data: { notificationMode: "all" },
        });
        yield* db.teamMember.update({
          where: { id: ALL_HANDS_ADMIN_TEAM_MEMBER_ID },
          data: { notificationMode: "relevant" },
        });
        yield* db.teamMessageBoardPost.create({
          data: {
            id: postId,
            title: {},
            content: {},
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
          },
        });
        yield* db.teamMessageBoardEvent.create({
          data: {
            id: postEventId,
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            sortPath: postEventId,
            activitySortPath: activityId,
          },
        });
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: commentId,
            content: {},
            postId,
            authorId: BRUNO_MEMBER_ID,
          },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: activityId,
            rootPostId: postId,
            sortPath: activityId,
            replyId: commentId,
          },
        });

        yield* markPostUnreadActivity({
          actorId: BRUNO_MEMBER_ID,
          commentId,
          mentionedMemberIds: [AUSTIN_MEMBER_ID],
        });
        yield* markPostUnreadActivity({
          actorId: BRUNO_MEMBER_ID,
          commentId,
          mentionedMemberIds: [AUSTIN_MEMBER_ID],
        });

        const subscribers = yield* db.teamMessageBoardPostSubscriber.findMany({
          where: { postId },
          orderBy: { teamMemberId: "asc" },
        });

        expect(subscribers).toEqual([
          expect.objectContaining({
            teamMemberId: ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
            notificationPreference: "default",
            hasUnreadActivity: true,
          }),
          expect.objectContaining({
            teamMemberId: ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
            notificationPreference: "default",
            hasUnreadActivity: true,
          }),
        ]);
        expect(subscribers.map(({ teamMemberId }) => teamMemberId)).not.toContain(
          ALL_HANDS_OWNER_TEAM_MEMBER_ID,
        );
        expect(subscribers).toHaveLength(2);

        yield* db.teamMessageBoardPostSubscriber.update({
          where: {
            postId_teamMemberId: {
              postId,
              teamMemberId: ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
            },
          },
          data: { hasUnreadActivity: false, lastSeenActivityId: activityId },
        });
        yield* markPostUnreadActivity({
          actorId: BRUNO_MEMBER_ID,
          commentId,
          mentionedMemberIds: [AUSTIN_MEMBER_ID],
        });

        expect(
          yield* db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
            where: {
              postId_teamMemberId: {
                postId,
                teamMemberId: ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
              },
            },
            select: { hasUnreadActivity: true, lastSeenActivityId: true },
          }),
        ).toEqual({ hasUnreadActivity: false, lastSeenActivityId: activityId });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
