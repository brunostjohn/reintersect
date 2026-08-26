import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { repliesQueries } from "#queries/replies";

interface ReplyQueryContext {
  memberId: string;
  orgId: string;
  userId: string;
}

interface PresenceArgs {
  id: string;
  postId: string;
  teamId: string;
}

const queryPresence = (ctx: ReplyQueryContext, args: PresenceArgs) =>
  runZQL(repliesQueries.replyPresenceById.fn({ args, ctx }));

const queryThreadNotificationMute = (ctx: ReplyQueryContext, rootReplyId: string) =>
  runZQL(repliesQueries.threadNotificationMute.fn({ args: { rootReplyId }, ctx }));

describe("replies.threadNotificationMute", () => {
  it.effect(
    "returns only the accessible member's root-thread row",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const [brunoTeamMember, austinTeamMember, sandboxMember] = yield* Effect.all([
          db.teamMember.findUniqueOrThrow({
            where: {
              teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
            },
          }),
          db.teamMember.findUniqueOrThrow({
            where: {
              teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: AUSTIN_MEMBER_ID },
            },
          }),
          db.member.findFirstOrThrow({
            where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
          }),
        ]);

        yield* Effect.all([
          db.teamMessageBoardPostCommentThreadSubscriber.upsert({
            where: {
              commentId_teamMemberId: {
                commentId: ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
                teamMemberId: brunoTeamMember.id,
              },
            },
            create: {
              id: "thread-mute-query-bruno",
              commentId: ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
              teamMemberId: brunoTeamMember.id,
              notificationsMuted: true,
              receiveNotifications: false,
            },
            update: { notificationsMuted: true, receiveNotifications: false },
          }),
          db.teamMessageBoardPostCommentThreadSubscriber.upsert({
            where: {
              commentId_teamMemberId: {
                commentId: ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
                teamMemberId: austinTeamMember.id,
              },
            },
            create: {
              id: "thread-mute-query-austin",
              commentId: ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
              teamMemberId: austinTeamMember.id,
              notificationsMuted: false,
              receiveNotifications: true,
            },
            update: { notificationsMuted: false, receiveNotifications: true },
          }),
        ]);

        const visible = yield* queryThreadNotificationMute(
          {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
          ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
        );
        const foreign = yield* queryThreadNotificationMute(
          {
            memberId: sandboxMember.id,
            orgId: SANDBOX_ORG_ID,
            userId: BRUNO_USER_ID,
          },
          ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
        );

        expect(visible?.teamMemberId).toBe(brunoTeamMember.id);
        expect(visible?.notificationsMuted).toBe(true);
        expect(foreign).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("replies.replyPresenceById", () => {
  it.effect(
    "resolves the row for an accessible member and hides it otherwise",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const brunoContext = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };
        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });
        const sandboxContext = {
          memberId: sandboxMember.id,
          orgId: SANDBOX_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        const presenceArgs = {
          id: ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
        };

        const visible = yield* queryPresence(brunoContext, presenceArgs);
        const foreign = yield* queryPresence(sandboxContext, presenceArgs);
        const missing = yield* queryPresence(brunoContext, {
          ...presenceArgs,
          id: "missing-comment",
        });
        const mismatchedPost = yield* queryPresence(brunoContext, {
          ...presenceArgs,
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
        });

        expect(visible?.id).toBe(ALL_HANDS_MENTION_VISUAL_COMMENT_ID);
        expect(foreign).toBeUndefined();
        expect(missing).toBeUndefined();
        expect(mismatchedPost).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
