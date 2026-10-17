import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { buildSortPath, deterministicUlid } from "@reintersect/database/ulid";
import { Effect } from "effect";
import { createAllDbsLayer, queryJoins, runZQL, validParagraphContent } from "#__test__/index";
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
            },
            update: { notificationsMuted: true },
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
            },
            update: { notificationsMuted: false },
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
        expect(
          yield* queryThreadNotificationMute(austinSession, ALL_HANDS_MENTION_VISUAL_COMMENT_ID),
        ).toMatchObject({ teamMemberId: austinTeamMember.id, notificationsMuted: false });
        expect(yield* queryThreadNotificationMute(brunoSession, "missing-root")).toBeUndefined();

        yield* db.teamMessageBoardPostCommentThreadSubscriber.update({
          where: { id: visible?.id },
          data: { notificationsMuted: false },
        });

        expect(
          yield* queryThreadNotificationMute(brunoSession, ALL_HANDS_MENTION_VISUAL_COMMENT_ID),
        ).toMatchObject({ teamMemberId: brunoTeamMember.id, notificationsMuted: false });

        yield* db.teamMember.update({
          where: { id: brunoTeamMember.id },
          data: { disabled: true },
        });

        expect(
          yield* queryThreadNotificationMute(brunoSession, ALL_HANDS_MENTION_VISUAL_COMMENT_ID),
        ).toBeUndefined();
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

const AUTHORED_BY_ME_REPLY_ID = "authored-by-me-reply";
const AUTHORED_BY_OTHER_REPLY_ID = "authored-by-other-reply";

const brunoSession = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const austinSession = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

describe("replies.replyById", () => {
  it.effect("resolves replies across accessible posts and circles", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const frensPost = yield* db.teamMessageBoardPost.findFirstOrThrow({
        where: { teamId: FRENS_TEAM_ID },
      });
      const sandboxMember = yield* db.member.findFirstOrThrow({
        where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
      });

      for (const postId of [ALL_HANDS_LAUNCH_RETRO_POST_ID, frensPost.id]) {
        const reply = yield* db.teamMessageBoardPostComment.create({
          data: {
            id: `scalar-reply-${postId}`,
            postId,
            authorId: BRUNO_MEMBER_ID,
            content: validParagraphContent,
          },
        });
        const visible = yield* runZQL(
          repliesQueries.replyById.fn({ args: { id: reply.id }, ctx: brunoSession }),
        );
        const foreign = yield* runZQL(
          repliesQueries.replyById.fn({
            args: { id: reply.id },
            ctx: { ...brunoSession, memberId: sandboxMember.id, orgId: SANDBOX_ORG_ID },
          }),
        );

        expect(visible).toMatchObject({ id: reply.id, postId });
        expect(foreign).toBeUndefined();
      }
      expect(
        yield* runZQL(
          repliesQueries.replyById.fn({ args: { id: "missing-reply" }, ctx: brunoSession }),
        ),
      ).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

const seedAuthoredReplies = Effect.fn("test.seedAuthoredReplies")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.createMany({
    data: [
      {
        id: AUTHORED_BY_ME_REPLY_ID,
        content: validParagraphContent,
        postId: testPostId(0),
        authorId: BRUNO_MEMBER_ID,
        createdAt: new Date("2200-01-01T00:00:00.000Z"),
      },
      {
        id: AUTHORED_BY_OTHER_REPLY_ID,
        content: validParagraphContent,
        postId: testPostId(0),
        authorId: AUSTIN_MEMBER_ID,
        createdAt: new Date("2200-01-02T00:00:00.000Z"),
      },
    ],
  });
});

const authoredByMeReplies = (ctx: ReplyQueryContext, limit: number) =>
  runZQL(repliesQueries.authoredByMe.fn({ args: { limit }, ctx }));

describe("replies.authoredByMe", () => {
  it.effect(
    "returns the member's own newest replies and never another member's",
    () =>
      Effect.gen(function* () {
        yield* seedAuthoredReplies();

        const brunoReplies = yield* authoredByMeReplies(brunoSession, 2);
        const austinReplies = yield* authoredByMeReplies(austinSession, 2);

        expect(brunoReplies.map(({ id }) => id)).toContain(AUTHORED_BY_ME_REPLY_ID);
        expect(brunoReplies.map(({ id }) => id)).not.toContain(AUTHORED_BY_OTHER_REPLY_ID);
        expect(brunoReplies.every(({ authorId }) => authorId === BRUNO_MEMBER_ID)).toBe(true);
        expect(austinReplies.map(({ id }) => id)).toContain(AUTHORED_BY_OTHER_REPLY_ID);
        expect(austinReplies.map(({ id }) => id)).not.toContain(AUTHORED_BY_ME_REPLY_ID);
        expect(austinReplies.every(({ authorId }) => authorId === AUSTIN_MEMBER_ID)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "caps the result at the requested limit",
    () =>
      Effect.gen(function* () {
        yield* seedAuthoredReplies();

        expect((yield* authoredByMeReplies(brunoSession, 1)).map(({ id }) => id)).toStrictEqual([
          AUTHORED_BY_ME_REPLY_ID,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("replies.latestOwnInPost", () => {
  it.effect(
    "finds the latest own reply across threads and authorizes the post",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const rootId = "latest-own-root";
        const subId = "latest-own-sub";
        const otherMemberId = "latest-other-member";
        const otherPostId = "latest-own-other-post";
        const rootTime = new Date("2200-01-01T00:00:00.000Z");
        const subTime = new Date("2200-01-02T00:00:00.000Z");
        const otherTime = new Date("2200-01-03T00:00:00.000Z");
        const rootEventId = deterministicUlid(rootTime.getTime(), rootId);
        const subEventId = deterministicUlid(subTime.getTime(), subId);
        const otherEventId = deterministicUlid(otherTime.getTime(), otherPostId);
        const subSortPath = buildSortPath(rootEventId, subEventId);

        yield* db.teamMessageBoardPostComment.createMany({
          data: [
            {
              id: rootId,
              content: validParagraphContent,
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              authorId: BRUNO_MEMBER_ID,
              createdAt: rootTime,
            },
            {
              id: subId,
              content: validParagraphContent,
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              repliesToId: rootId,
              authorId: BRUNO_MEMBER_ID,
              createdAt: subTime,
            },
            {
              id: otherMemberId,
              content: validParagraphContent,
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              authorId: AUSTIN_MEMBER_ID,
              createdAt: otherTime,
            },
            {
              id: otherPostId,
              content: validParagraphContent,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              authorId: BRUNO_MEMBER_ID,
              createdAt: otherTime,
            },
          ],
        });
        yield* db.teamMessageBoardPostEvent.createMany({
          data: [
            {
              id: rootEventId,
              rootPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              sortPath: rootEventId,
              replyId: rootId,
            },
            {
              id: subEventId,
              rootPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              parentId: rootEventId,
              sortPath: subSortPath,
              replyId: subId,
            },
            {
              id: deterministicUlid(otherTime.getTime(), otherMemberId),
              rootPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              sortPath: deterministicUlid(otherTime.getTime(), otherMemberId),
              replyId: otherMemberId,
            },
            {
              id: otherEventId,
              rootPostId: ALL_HANDS_DISCUSSION_POST_ID,
              sortPath: otherEventId,
              replyId: otherPostId,
            },
          ],
        });

        const latest = (ctx: ReplyQueryContext, postId = ALL_HANDS_LAUNCH_RETRO_POST_ID) =>
          runZQL(
            repliesQueries.latestOwnInPost.fn({
              args: { postId, teamId: ALL_HANDS_TEAM_ID },
              ctx,
            }),
          );
        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });

        expect(yield* latest(brunoSession)).toMatchObject({
          id: subId,
          event: { id: subEventId, sortPath: subSortPath },
        });
        expect((yield* latest(brunoSession, ALL_HANDS_DISCUSSION_POST_ID))?.id).toBe(otherPostId);
        expect((yield* latest(austinSession))?.id).toBe(otherMemberId);
        expect(
          yield* latest({
            memberId: sandboxMember.id,
            orgId: SANDBOX_ORG_ID,
            userId: BRUNO_USER_ID,
          }),
        ).toBeUndefined();

        yield* db.teamMessageBoardPostComment.delete({ where: { id: subId } });
        expect((yield* latest(brunoSession))?.id).toBe(rootId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const LOCATION_SUBREPLY_ID = "location-subreply";

const replyLocation = (ctx: ReplyQueryContext, id: string) =>
  runZQL(repliesQueries.location.fn({ args: { id }, ctx }));

describe("replies.location", () => {
  it.effect(
    "resolves an accessible reply's post and parent without relations through the non-scalar accessible-post filter and hides it otherwise",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: LOCATION_SUBREPLY_ID,
            content: validParagraphContent,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            repliesToId: ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
            authorId: AUSTIN_MEMBER_ID,
          },
        });

        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });

        const subreply = yield* replyLocation(brunoSession, LOCATION_SUBREPLY_ID);
        const root = yield* replyLocation(brunoSession, ALL_HANDS_MENTION_VISUAL_COMMENT_ID);
        const foreign = yield* replyLocation(
          { memberId: sandboxMember.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
          LOCATION_SUBREPLY_ID,
        );
        const missing = yield* replyLocation(brunoSession, "missing-comment");

        expect(subreply).toMatchObject({
          id: LOCATION_SUBREPLY_ID,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          repliesToId: ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
        });
        expect(subreply).not.toHaveProperty("author");
        expect(subreply).not.toHaveProperty("reactions");
        expect(root).toMatchObject({
          id: ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          repliesToId: null,
        });
        expect(foreign).toBeUndefined();
        expect(missing).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("replies.byline", () => {
  it.effect(
    "reads an accessible reply with its author and nothing else, and hides it otherwise",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });

        const byline = (ctx: ReplyQueryContext, id: string) =>
          runZQL(repliesQueries.byline.fn({ args: { id }, ctx }));

        const reply = yield* byline(brunoSession, ALL_HANDS_MENTION_VISUAL_COMMENT_ID);
        const foreign = yield* byline(
          { memberId: sandboxMember.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
          ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
        );

        expect(reply).toMatchObject({
          id: ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          author: { member: { user: { firstName: expect.any(String) } } },
        });
        expect(reply).not.toHaveProperty("reactions");
        expect(reply).not.toHaveProperty("replies");
        expect(foreign).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("replies.authoredInGeneralByMe", () => {
  it.effect(
    "counts an unfiled chat message in General and ignores internal ones and other circles",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
        const inGeneral = () => runZQL(repliesQueries.authoredInGeneralByMe.fn({ args: {}, ctx }));
        const message = (teamId: string, internal: boolean) =>
          db.teamMessageBoardPostComment.create({
            data: {
              teamId,
              authorId: BRUNO_MEMBER_ID,
              content: validParagraphContent,
              filing: "pending",
              internal,
            },
          });

        yield* db.team.update({ where: { id: FRENS_TEAM_ID }, data: { slug: "general" } });
        yield* db.teamMessageBoardPostComment.updateMany({
          where: { authorId: BRUNO_MEMBER_ID },
          data: { authorId: AUSTIN_MEMBER_ID },
        });
        yield* message(ALL_HANDS_TEAM_ID, false);
        yield* message(FRENS_TEAM_ID, true);

        expect(yield* inGeneral()).toBeUndefined();

        const sent = yield* message(FRENS_TEAM_ID, false);

        expect((yield* inGeneral())?.id).toBe(sent.id);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.queries] replies.threadNotificationMute plan", () => {
  it("drives the thread's post access from the pinned root reply", () => {
    const joins = queryJoins(
      repliesQueries.threadNotificationMute.fn({
        args: { rootReplyId: "reply-1" },
        ctx: { memberId: "member-1", orgId: "org-1", userId: "user-1" },
      }),
    );
    const flipAt = (path: string) => joins.find((join) => join.path === path)?.flip;

    expect(flipAt("teamMessageBoardPostCommentThreadSubscriber>comment")).toBe(false);
    expect(flipAt("teamMessageBoardPostCommentThreadSubscriber>comment>post")).toBe(false);
    expect(flipAt("teamMessageBoardPostCommentThreadSubscriber>comment>post>team")).toBe(false);
    expect(
      flipAt("teamMessageBoardPostCommentThreadSubscriber>comment>post>team>teamMembers"),
    ).toBe(false);
  });
});
