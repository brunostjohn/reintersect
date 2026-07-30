import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect, Layer } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { RealtimeActivityAccessPolicy } from "#services/realtimeActivityAccess";

const brunoSession = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};
const fabiaSession = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};
const TestLayer = RealtimeActivityAccessPolicy.Default.pipe(
  Layer.provideMerge(createServerTestLayer({ seed: true })),
);

describe("realtime activity authorization", () => {
  it.effect(
    "filters observed posts to teams the session member can access",
    Effect.fn(function* () {
      const access = yield* RealtimeActivityAccessPolicy;
      const requestedPostIds = [testPostId(0), ALL_HANDS_DISCUSSION_POST_ID];

      const brunoPostIds = yield* access.accessiblePostIds(requestedPostIds, brunoSession);
      const fabiaPostIds = yield* access.accessiblePostIds(requestedPostIds, fabiaSession);

      expect([...brunoPostIds].sort()).toStrictEqual([...requestedPostIds].sort());
      expect([...fabiaPostIds]).toStrictEqual([ALL_HANDS_DISCUSSION_POST_ID]);
    }, Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "denies post access when the session member is deactivated",
    Effect.fn(function* () {
      const access = yield* RealtimeActivityAccessPolicy;
      const db = yield* PrismaService;
      yield* db.member.update({
        where: { id: BRUNO_MEMBER_ID },
        data: { deactivated: true },
      });

      const postIds = yield* access.accessiblePostIds([testPostId(0)], brunoSession);

      expect([...postIds]).toStrictEqual([]);
    }, Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "allows comment typing only for top-level comments on accessible posts",
    Effect.fn(function* () {
      const access = yield* RealtimeActivityAccessPolicy;
      const db = yield* PrismaService;
      const topLevelComment = yield* db.teamMessageBoardPostComment.findFirst({
        where: { postId: ALL_HANDS_DISCUSSION_POST_ID, repliesToId: null },
        select: { id: true },
      });
      const subreply = yield* db.teamMessageBoardPostComment.findFirst({
        where: { postId: ALL_HANDS_DISCUSSION_POST_ID, repliesToId: { not: null } },
        select: { id: true },
      });

      expect(topLevelComment).not.toBeNull();
      expect(subreply).not.toBeNull();
      if (!topLevelComment) throw new Error("Expected seeded top-level comment");
      if (!subreply) throw new Error("Expected seeded subreply");

      expect(
        (yield* access.allowedCommentTyping(
          [{ postId: ALL_HANDS_DISCUSSION_POST_ID, commentId: topLevelComment.id }],
          brunoSession,
        )).has(topLevelComment.id),
      ).toBe(true);
      expect(
        (yield* access.allowedCommentTyping(
          [{ postId: ALL_HANDS_DISCUSSION_POST_ID, commentId: subreply.id }],
          brunoSession,
        )).has(subreply.id),
      ).toBe(false);
      expect(
        (yield* access.allowedCommentTyping(
          [{ postId: testPostId(0), commentId: topLevelComment.id }],
          brunoSession,
        )).has(topLevelComment.id),
      ).toBe(false);
    }, Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "denies comment typing on posts the session member cannot access",
    Effect.fn(function* () {
      const access = yield* RealtimeActivityAccessPolicy;
      const db = yield* PrismaService;
      const topLevelComment = yield* db.teamMessageBoardPostComment.findFirst({
        where: { postId: ALL_HANDS_DISCUSSION_POST_ID, repliesToId: null },
        select: { id: true },
      });

      expect(topLevelComment).not.toBeNull();
      if (!topLevelComment) throw new Error("Expected seeded top-level comment");

      yield* db.teamMember.update({
        where: {
          teamId_memberId: {
            teamId: ALL_HANDS_TEAM_ID,
            memberId: FABIA_MEMBER_ID,
          },
        },
        data: { disabled: true },
      });

      expect(
        (yield* access.allowedCommentTyping(
          [{ postId: ALL_HANDS_DISCUSSION_POST_ID, commentId: topLevelComment.id }],
          fabiaSession,
        )).has(topLevelComment.id),
      ).toBe(false);
    }, Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "batch filters comment typing by post access, matching post id, and top-level comments",
    Effect.fn(function* () {
      const access = yield* RealtimeActivityAccessPolicy;
      const db = yield* PrismaService;
      const allHandsTopLevelComment = yield* db.teamMessageBoardPostComment.findFirst({
        where: { postId: ALL_HANDS_DISCUSSION_POST_ID, repliesToId: null },
        select: { id: true },
      });
      const allHandsSubreply = yield* db.teamMessageBoardPostComment.findFirst({
        where: { postId: ALL_HANDS_DISCUSSION_POST_ID, repliesToId: { not: null } },
        select: { id: true },
      });
      const brunoOnlyCommentId = createId();
      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: brunoOnlyCommentId,
          postId: testPostId(0),
          authorId: BRUNO_MEMBER_ID,
          content: { type: "doc", content: [] },
        },
      });

      expect(allHandsTopLevelComment).not.toBeNull();
      expect(allHandsSubreply).not.toBeNull();
      if (!allHandsTopLevelComment) throw new Error("Expected seeded top-level comment");
      if (!allHandsSubreply) throw new Error("Expected seeded subreply");

      const allowed = yield* access.allowedCommentTyping(
        [
          {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            commentId: allHandsTopLevelComment.id,
          },
          {
            postId: testPostId(0),
            commentId: allHandsTopLevelComment.id,
          },
          {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            commentId: allHandsSubreply.id,
          },
          {
            postId: testPostId(0),
            commentId: brunoOnlyCommentId,
          },
        ],
        fabiaSession,
      );

      expect([...allowed]).toStrictEqual([allHandsTopLevelComment.id]);
    }, Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "allows DM typing for active same-org members without an existing conversation",
    Effect.fn(function* () {
      const access = yield* RealtimeActivityAccessPolicy;
      const db = yield* PrismaService;
      const userId = createId();
      const memberId = createId();

      yield* db.user.create({
        data: {
          id: userId,
          name: "Realtime No Conversation",
          email: `${userId}@example.com`,
          emailVerified: true,
          firstName: "Realtime",
          lastName: "No Conversation",
        },
      });
      yield* db.member.create({
        data: {
          id: memberId,
          userId,
          organizationId: REINTERSECT_ORG_ID,
          role: "member",
        },
      });

      expect((yield* access.allowedDmPartners([memberId], brunoSession)).has(memberId)).toBe(true);
    }, Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "denies DM typing when the session member is deactivated",
    Effect.fn(function* () {
      const access = yield* RealtimeActivityAccessPolicy;
      const db = yield* PrismaService;
      yield* db.member.update({
        where: { id: BRUNO_MEMBER_ID },
        data: { deactivated: true },
      });

      expect(
        (yield* access.allowedDmPartners([FABIA_MEMBER_ID], brunoSession)).has(FABIA_MEMBER_ID),
      ).toBe(false);
    }, Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "denies DM typing for deactivated or different-org members",
    Effect.fn(function* () {
      const access = yield* RealtimeActivityAccessPolicy;
      const db = yield* PrismaService;
      const deactivatedUserId = createId();
      const deactivatedMemberId = createId();
      const externalOrgId = createId();
      const externalUserId = createId();
      const externalMemberId = createId();

      yield* db.user.create({
        data: {
          id: deactivatedUserId,
          name: "Realtime Deactivated",
          email: `${deactivatedUserId}@example.com`,
          emailVerified: true,
          firstName: "Realtime",
          lastName: "Deactivated",
        },
      });
      yield* db.member.create({
        data: {
          id: deactivatedMemberId,
          userId: deactivatedUserId,
          organizationId: REINTERSECT_ORG_ID,
          role: "member",
          deactivated: true,
        },
      });
      yield* db.organization.create({
        data: {
          id: externalOrgId,
          name: "External Org",
        },
      });
      yield* db.user.create({
        data: {
          id: externalUserId,
          name: "Realtime External",
          email: `${externalUserId}@example.com`,
          emailVerified: true,
          firstName: "Realtime",
          lastName: "External",
        },
      });
      yield* db.member.create({
        data: {
          id: externalMemberId,
          userId: externalUserId,
          organizationId: externalOrgId,
          role: "member",
        },
      });

      const allowed = yield* access.allowedDmPartners(
        [deactivatedMemberId, externalMemberId],
        brunoSession,
      );

      expect(allowed.has(deactivatedMemberId)).toBe(false);
      expect(allowed.has(externalMemberId)).toBe(false);
    }, Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "batch filters DM partners by active same-org membership and active session member",
    Effect.fn(function* () {
      const access = yield* RealtimeActivityAccessPolicy;
      const db = yield* PrismaService;
      const activeUserId = createId();
      const activeMemberId = createId();
      const deactivatedUserId = createId();
      const deactivatedMemberId = createId();
      const externalOrgId = createId();
      const externalUserId = createId();
      const externalMemberId = createId();

      yield* db.user.create({
        data: {
          id: activeUserId,
          name: "Realtime Active Batch",
          email: `${activeUserId}@example.com`,
          emailVerified: true,
          firstName: "Realtime",
          lastName: "Active Batch",
        },
      });
      yield* db.member.create({
        data: {
          id: activeMemberId,
          userId: activeUserId,
          organizationId: REINTERSECT_ORG_ID,
          role: "member",
        },
      });
      yield* db.user.create({
        data: {
          id: deactivatedUserId,
          name: "Realtime Deactivated Batch",
          email: `${deactivatedUserId}@example.com`,
          emailVerified: true,
          firstName: "Realtime",
          lastName: "Deactivated Batch",
        },
      });
      yield* db.member.create({
        data: {
          id: deactivatedMemberId,
          userId: deactivatedUserId,
          organizationId: REINTERSECT_ORG_ID,
          role: "member",
          deactivated: true,
        },
      });
      yield* db.organization.create({
        data: {
          id: externalOrgId,
          name: "External Batch Org",
        },
      });
      yield* db.user.create({
        data: {
          id: externalUserId,
          name: "Realtime External Batch",
          email: `${externalUserId}@example.com`,
          emailVerified: true,
          firstName: "Realtime",
          lastName: "External Batch",
        },
      });
      yield* db.member.create({
        data: {
          id: externalMemberId,
          userId: externalUserId,
          organizationId: externalOrgId,
          role: "member",
        },
      });

      expect(
        yield* access.allowedDmPartners(
          [activeMemberId, deactivatedMemberId, externalMemberId, BRUNO_MEMBER_ID],
          brunoSession,
        ),
      ).toStrictEqual(new Set([activeMemberId]));

      yield* db.member.update({
        where: { id: BRUNO_MEMBER_ID },
        data: { deactivated: true },
      });

      expect(
        yield* access.allowedDmPartners([activeMemberId, FABIA_MEMBER_ID], brunoSession),
      ).toStrictEqual(new Set());
    }, Effect.provide(TestLayer)),
    { timeout: 30_000 },
  );
});
