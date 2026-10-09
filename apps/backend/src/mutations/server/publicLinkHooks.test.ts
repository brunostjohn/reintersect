import type { PublicLinkKind } from "@reintersect/effect/types/publicLink";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_TYPOGRAPHY_POST_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { aiConversationServerMutators } from "#mutations/server/ai/conversation";
import { commentServerMutators } from "#mutations/server/comment";
import { postServerMutators } from "#mutations/server/post";
import { teamServerMutators } from "#mutations/server/team";
import { teamMemberServerMutators } from "#mutations/server/teamMember";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

interface SeedLinkOptions {
  readonly kind: PublicLinkKind;
  readonly teamId?: string;
  readonly postId?: string;
  readonly agentConversationId?: string;
  readonly includeReplies?: boolean;
  readonly createdById?: string;
}

const seedLink = Effect.fn("test.seedPublicLink")(function* (options: SeedLinkOptions) {
  const db = yield* PrismaService;

  const token = createId();

  yield* db.publicLink.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      token,
      title: "Shared",
      snapshotAt: new Date(),
      createdById: FABIA_MEMBER_ID,
      ...options,
    },
  });

  return token;
});

const revalidatedTokens = Effect.gen(function* () {
  const jobs = yield* BackgroundJobsTest;

  const scheduled = yield* jobs.getScheduledJobs;

  return scheduled.flatMap((job) =>
    job.jobId === "revalidate-public-links" ? job.payload.links.map(({ token }) => token) : [],
  );
});

interface LinkScope {
  readonly teamId?: string;
  readonly postId?: string;
}

const remainingLinks = (where: LinkScope) =>
  Effect.flatMap(PrismaService, (db) => db.publicLink.count({ where }));

describe("[zero.server] public link hooks on source deletion", () => {
  it.effect(
    "post.delete revalidates the post's post and decision links read before the cascade",
    Effect.fn(
      function* () {
        const postToken = yield* seedLink({
          kind: "post",
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          includeReplies: true,
        });
        const decisionToken = yield* seedLink({
          kind: "decision",
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });
        const otherToken = yield* seedLink({ kind: "post", postId: AUSTIN_TYPOGRAPHY_POST_ID });

        const exit = yield* runMutator(postServerMutators.delete, {
          args: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID, teamSlug: "all-hands" },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const tokens = yield* revalidatedTokens;

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(tokens).toHaveLength(2);
        expect(tokens).toEqual(expect.arrayContaining([postToken, decisionToken]));
        expect(tokens).not.toContain(otherToken);
        expect(yield* remainingLinks({ postId: ALL_HANDS_LAUNCH_RETRO_POST_ID })).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "comment.delete revalidates the post link with replies and the decision link",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const replyId = createId();
        const repliesToken = yield* seedLink({
          kind: "post",
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          includeReplies: true,
        });
        const decisionToken = yield* seedLink({
          kind: "decision",
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: replyId,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            content: validParagraphContent,
            authorId: FABIA_MEMBER_ID,
          },
        });

        const exit = yield* runMutator(commentServerMutators.delete, {
          args: { id: replyId },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const tokens = yield* revalidatedTokens;

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(tokens).toHaveLength(2);
        expect(tokens).toEqual(expect.arrayContaining([repliesToken, decisionToken]));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "comment.delete schedules nothing for a post link without replies",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const replyId = createId();

        yield* seedLink({
          kind: "post",
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          includeReplies: false,
        });
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: replyId,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            content: validParagraphContent,
            authorId: FABIA_MEMBER_ID,
          },
        });
        yield* runMutator(commentServerMutators.delete, { args: { id: replyId }, ctx: fabiaCtx });

        expect(yield* revalidatedTokens).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "ai.deleteConversation revalidates the chat link it deletes",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = createId();

        yield* db.memberAgentConversation.create({
          data: {
            id: conversationId,
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "New Chat",
          },
        });

        const chatToken = yield* seedLink({
          kind: "agentChat",
          agentConversationId: conversationId,
          createdById: BRUNO_MEMBER_ID,
        });

        yield* runMutator(aiConversationServerMutators.deleteConversation, {
          args: { id: conversationId },
          ctx: brunoCtx,
        });

        expect(yield* revalidatedTokens).toStrictEqual([chatToken]);
        expect(yield* db.publicLink.count({ where: { agentConversationId: conversationId } })).toBe(
          0,
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "team.delete revalidates every link in the circle read before the cascade",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const teamId = createId();
        const slug = `doomed-${teamId}`;

        yield* db.team.create({
          data: {
            id: teamId,
            name: "Doomed circle",
            emoji: "🗑️",
            slug,
            orgId: REINTERSECT_ORG_ID,
            teamMembers: { create: { id: createId(), memberId: BRUNO_MEMBER_ID, role: "owner" } },
          },
        });

        const circleToken = yield* seedLink({ kind: "post", teamId, createdById: BRUNO_MEMBER_ID });

        yield* seedLink({ kind: "post", teamId: ALL_HANDS_TEAM_ID });
        yield* runMutator(teamServerMutators.delete, { args: { slug }, ctx: brunoCtx });

        expect(yield* revalidatedTokens).toStrictEqual([circleToken]);
        expect(yield* remainingLinks({ teamId })).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "a sole owner leaving deletes the circle and revalidates its links read before the cascade",
    Effect.fn(
      function* () {
        const circleToken = yield* seedLink({
          kind: "post",
          teamId: BRUNO_TEAM_ID,
          createdById: BRUNO_MEMBER_ID,
        });

        yield* runMutator(teamMemberServerMutators.leave, {
          args: { teamId: BRUNO_TEAM_ID },
          ctx: brunoCtx,
        });

        expect(yield* revalidatedTokens).toStrictEqual([circleToken]);
        expect(yield* remainingLinks({ teamId: BRUNO_TEAM_ID })).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] public link hooks on lost circle access", () => {
  it.effect(
    "teamMember.remove revalidates only the removed member's links in that circle",
    Effect.fn(
      function* () {
        const fabiaToken = yield* seedLink({ kind: "post", teamId: ALL_HANDS_TEAM_ID });

        yield* seedLink({
          kind: "post",
          teamId: ALL_HANDS_TEAM_ID,
          postId: AUSTIN_TYPOGRAPHY_POST_ID,
          createdById: AUSTIN_MEMBER_ID,
        });
        yield* runMutator(teamMemberServerMutators.remove, {
          args: { teamSlug: "all-hands", memberId: FABIA_MEMBER_ID },
          ctx: brunoCtx,
        });

        expect(yield* revalidatedTokens).toStrictEqual([fabiaToken]);
        expect(yield* remainingLinks({ teamId: ALL_HANDS_TEAM_ID })).toBe(2);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "teamMember.leave revalidates the leaving member's links in a surviving circle",
    Effect.fn(
      function* () {
        const fabiaToken = yield* seedLink({ kind: "post", teamId: ALL_HANDS_TEAM_ID });

        yield* seedLink({
          kind: "post",
          teamId: ALL_HANDS_TEAM_ID,
          postId: AUSTIN_TYPOGRAPHY_POST_ID,
          createdById: AUSTIN_MEMBER_ID,
        });
        yield* runMutator(teamMemberServerMutators.leave, {
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx: fabiaCtx,
        });

        expect(yield* revalidatedTokens).toStrictEqual([fabiaToken]);
        expect(yield* remainingLinks({ teamId: ALL_HANDS_TEAM_ID })).toBe(2);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "team.transitionToPrivate revalidates the circle's links",
    Effect.fn(
      function* () {
        const circleToken = yield* seedLink({ kind: "post", teamId: ALL_HANDS_TEAM_ID });

        yield* runMutator(teamServerMutators.transitionToPrivate, {
          args: { id: ALL_HANDS_TEAM_ID },
          ctx: brunoCtx,
        });

        expect(yield* revalidatedTokens).toStrictEqual([circleToken]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
