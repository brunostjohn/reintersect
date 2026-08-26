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
import { Effect } from "effect";
import { markPostUnreadActivity } from "#notifications/postUnreadActivity";

describe("markPostUnreadActivity", () => {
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
            receiveNotifications: false,
            hasUnreadActivity: true,
          }),
          expect.objectContaining({
            teamMemberId: ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
            notificationPreference: "default",
            receiveNotifications: false,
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
