import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
  DECISION_DEMO_POST_ID,
  DECISION_DEMO_PUSHBACK_REPLY_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL, validParagraphContent } from "#__test__/index";
import { citationQueries } from "#queries/citations";

interface CitationContext {
  memberId: string;
  orgId: string;
  userId: string;
}

const PRIVATE_CIRCLE_REPLY_ID = "citation-fabia-only-reply";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const fabiaContext = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const queryCitedPost = (ctx: CitationContext, postId: string) =>
  runZQL(citationQueries.citedPost.fn({ args: { postId }, ctx }));

const queryCitedReply = (ctx: CitationContext, replyId: string) =>
  runZQL(citationQueries.citedReply.fn({ args: { replyId }, ctx }));

const sandboxContextFor = Effect.fn("sandboxContextFor")(function* (userId: string) {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId };
});

const deactivateMember = Effect.fn("deactivateMember")(function* (memberId: string) {
  const db = yield* PrismaService;

  yield* db.member.update({ where: { id: memberId }, data: { deactivated: true } });
});

const createPrivateCircleReply = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: PRIVATE_CIRCLE_REPLY_ID,
      postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
      authorId: FABIA_MEMBER_ID,
      content: validParagraphContent,
    },
  });
});

describe("citations.citedPost", () => {
  it.effect(
    "resolves the cited post and its author for a circle member",
    () =>
      Effect.gen(function* () {
        const post = yield* queryCitedPost(brunoContext, DECISION_DEMO_POST_ID);

        expect(post?.id).toBe(DECISION_DEMO_POST_ID);
        expect(post?.teamId).toBe(ALL_HANDS_TEAM_ID);
        expect(post?.author?.id).toBe(BRUNO_MEMBER_ID);
        expect(post?.author?.user?.id).toBe(BRUNO_USER_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect("hides the cited post from a member of another workspace", () =>
    Effect.gen(function* () {
      const sandboxContext = yield* sandboxContextFor(BRUNO_USER_ID);

      const post = yield* queryCitedPost(sandboxContext, DECISION_DEMO_POST_ID);

      expect(post).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides a cited post that lives in a circle the member does not belong to", () =>
    Effect.gen(function* () {
      const forCircleMember = yield* queryCitedPost(
        fabiaContext,
        FABIA_ONLY_MENTION_VISUAL_POST_ID,
      );
      const forOutsider = yield* queryCitedPost(brunoContext, FABIA_ONLY_MENTION_VISUAL_POST_ID);

      expect(forCircleMember?.id).toBe(FABIA_ONLY_MENTION_VISUAL_POST_ID);
      expect(forOutsider).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides the cited post once the membership is deactivated", () =>
    Effect.gen(function* () {
      yield* deactivateMember(BRUNO_MEMBER_ID);

      const post = yield* queryCitedPost(brunoContext, DECISION_DEMO_POST_ID);

      expect(post).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns undefined for a post that does not exist", () =>
    Effect.gen(function* () {
      const post = yield* queryCitedPost(brunoContext, "missing-post");

      expect(post).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("citations.citedReply", () => {
  it.effect(
    "resolves the cited reply and its author for a circle member",
    () =>
      Effect.gen(function* () {
        const reply = yield* queryCitedReply(brunoContext, DECISION_DEMO_LET_IT_RIDE_REPLY_ID);

        expect(reply?.id).toBe(DECISION_DEMO_LET_IT_RIDE_REPLY_ID);
        expect(reply?.postId).toBe(DECISION_DEMO_POST_ID);
        expect(reply?.post?.id).toBe(DECISION_DEMO_POST_ID);
        expect(reply?.post?.teamId).toBe(ALL_HANDS_TEAM_ID);
        expect(reply?.author?.id).toBe(AUSTIN_MEMBER_ID);
        expect(reply?.author?.user?.id).toBe(AUSTIN_USER_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect("exposes the parent reply a cited subreply hangs from", () =>
    Effect.gen(function* () {
      const subreply = yield* queryCitedReply(brunoContext, DECISION_DEMO_PUSHBACK_REPLY_ID);

      expect(subreply?.repliesToId).toBe(DECISION_DEMO_LET_IT_RIDE_REPLY_ID);
      expect(subreply?.post?.id).toBe(DECISION_DEMO_POST_ID);
      expect(subreply?.post?.teamId).toBe(ALL_HANDS_TEAM_ID);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides the cited reply from a member of another workspace", () =>
    Effect.gen(function* () {
      const sandboxContext = yield* sandboxContextFor(BRUNO_USER_ID);

      const reply = yield* queryCitedReply(sandboxContext, DECISION_DEMO_LET_IT_RIDE_REPLY_ID);

      expect(reply).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides a cited reply whose post lives in a circle the member does not belong to", () =>
    Effect.gen(function* () {
      yield* createPrivateCircleReply;

      const forCircleMember = yield* queryCitedReply(fabiaContext, PRIVATE_CIRCLE_REPLY_ID);
      const forOutsider = yield* queryCitedReply(brunoContext, PRIVATE_CIRCLE_REPLY_ID);

      expect(forCircleMember?.id).toBe(PRIVATE_CIRCLE_REPLY_ID);
      expect(forOutsider).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides the cited reply once the membership is deactivated", () =>
    Effect.gen(function* () {
      yield* deactivateMember(BRUNO_MEMBER_ID);

      const reply = yield* queryCitedReply(brunoContext, DECISION_DEMO_LET_IT_RIDE_REPLY_ID);

      expect(reply).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns undefined for a reply that does not exist", () =>
    Effect.gen(function* () {
      const reply = yield* queryCitedReply(brunoContext, "missing-reply");

      expect(reply).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
