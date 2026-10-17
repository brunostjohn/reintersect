import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Effect, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider } from "#__test__/index";
import { seedWelcomePost } from "#workspace/seedWelcomePost";

const ORGANIZATION_ID = "welcome-organization";
const USER_ID = "welcome-owner-user";
const WORKSPACE_NAME = "Northwind";

const createWorkspace = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.user.create({
    data: {
      id: USER_ID,
      name: "Ada Owner",
      email: "ada@example.com",
      emailVerified: true,
    },
  });

  yield* db.organization.create({
    data: { id: ORGANIZATION_ID, name: WORKSPACE_NAME, slug: "northwind" },
  });

  const member = yield* db.member.create({
    data: {
      id: createId(),
      organizationId: ORGANIZATION_ID,
      userId: USER_ID,
      role: "owner",
    },
  });

  yield* db.actor.create({
    data: { id: member.id, kind: "member", memberId: member.id, createdAt: member.createdAt },
  });

  return member;
});

interface GeneralCircleOptions {
  readonly memberId: string;
  readonly kind: "chat" | "posts";
}

const createGeneralCircle = Effect.fn("test.createGeneralCircle")(function* ({
  memberId,
  kind,
}: GeneralCircleOptions) {
  const db = yield* PrismaService;

  const createdAt = new Date();
  const team = yield* db.team.create({
    data: {
      id: createId(),
      name: "General",
      slug: "general",
      emoji: "💬",
      orgId: ORGANIZATION_ID,
      visibility: "public",
      kind,
      createdAt,
      head: { create: { createdAt } },
    },
  });

  const teamMember = yield* db.teamMember.create({
    data: { id: createId(), teamId: team.id, memberId, role: "owner" },
  });

  return { team, teamMember };
});

const circleHead = Effect.fn("test.circleHead")(function* (teamId: string) {
  const db = yield* PrismaService;

  const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId }, select: teamHeadSelect });

  return teamHead(team);
});

const seedOwnerWelcomePost = seedWelcomePost({
  organizationId: ORGANIZATION_ID,
  workspaceName: WORKSPACE_NAME,
  ownerUserId: USER_ID,
});

describe("workspace.seedWelcomePost", () => {
  it.effect(
    "posts Reintersect's welcome as a chat message at the top of a chat General, filed as its own conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const member = yield* createWorkspace;
        const { team } = yield* createGeneralCircle({ memberId: member.id, kind: "chat" });

        yield* seedOwnerWelcomePost;

        const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
          where: { teamId: team.id },
        });

        expect(post).toMatchObject({
          authorId: CIRCLE_AGENT_ACTOR_ID,
          aiGeneratedTitle: "Welcome to Northwind",
          fromChat: true,
          seeded: true,
          promotedAt: null,
        });
        expect(
          yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({ where: { id: post.id } }),
        ).toMatchObject({ commentCount: 1, eventCount: 1, appEventCount: 0 });
        expect(post.id.startsWith("welcome-to-northwind-")).toBe(true);

        const message = yield* db.teamMessageBoardPostComment.findFirstOrThrow({
          where: { teamId: team.id },
        });

        expect(message).toMatchObject({
          postId: post.id,
          authorId: CIRCLE_AGENT_ACTOR_ID,
          filing: "explicit",
          internal: false,
        });

        const text = JSON.stringify(message.content);

        expect(text).toContain("Welcome to Northwind!");
        expect(text).not.toMatch(/—|\bRei\b|\bpost\b/u);

        const entry = yield* db.circleStreamEntry.findFirstOrThrow({ where: { teamId: team.id } });

        expect(entry).toMatchObject({ kind: "message", messageId: message.id });

        const replyEvent = yield* db.teamMessageBoardPostEvent.findFirstOrThrow({
          where: { rootPostId: post.id },
        });

        expect(replyEvent).toMatchObject({ kind: "reply", replyId: message.id });

        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: post.id } });

        expect(card).toMatchObject({
          teamId: team.id,
          titleText: "Welcome to Northwind",
          titleSource: "machine",
          phase: "discussing",
        });

        const seededTeam = yield* circleHead(team.id);

        expect(seededTeam.latestStreamEntryId).toBe(entry.id);
        expect(seededTeam.latestActivityId).toBe(replyEvent.id);
        expect(seededTeam.postCount).toBe(0);
        expect(yield* db.teamMessageBoardEvent.count({ where: { teamId: team.id } })).toBe(0);
        expect(yield* db.teamMessageBoardPostSubscriber.count({})).toBe(0);
        expect(yield* db.conversationMember.count({ where: { postId: post.id } })).toBe(0);
        expect(
          yield* db.actor.findUniqueOrThrow({ where: { id: CIRCLE_AGENT_ACTOR_ID } }),
        ).toMatchObject({ kind: "agent" });

        const jobs = yield* bgJobs.getScheduledJobs;

        expect(jobs.filter((job) => job.jobId === "sync-post-to-meilisearch")).toHaveLength(1);
        expect(jobs.filter((job) => job.jobId === "sync-comment-to-meilisearch")).toHaveLength(1);
        expect(jobs.filter((job) => job.jobId === "create-comment-notifications")).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: false })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps one welcome message when the seed runs twice in a chat General",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const member = yield* createWorkspace;
        const { team } = yield* createGeneralCircle({ memberId: member.id, kind: "chat" });

        yield* seedOwnerWelcomePost;
        yield* seedOwnerWelcomePost;

        expect(yield* db.teamMessageBoardPost.count({ where: { teamId: team.id } })).toBe(1);
        expect(yield* db.teamMessageBoardPostComment.count({ where: { teamId: team.id } })).toBe(1);
        expect(yield* db.circleStreamEntry.count({ where: { teamId: team.id } })).toBe(1);
        expect(yield* db.conversationCard.count({ where: { teamId: team.id } })).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: false })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "publishes the welcome post in a posts-only General and subscribes the owner",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const member = yield* createWorkspace;
        const { team, teamMember } = yield* createGeneralCircle({
          memberId: member.id,
          kind: "posts",
        });

        yield* seedOwnerWelcomePost;

        const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
          where: { teamId: team.id },
        });

        expect(post.authorId).toBe(member.id);
        expect(post.seeded).toBe(true);
        expect(
          yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({ where: { id: post.id } }),
        ).toMatchObject({ commentCount: 0, eventCount: 0, appEventCount: 0 });
        expect(post.id.startsWith("welcome-to-northwind-")).toBe(true);
        expect(post.title).toEqual({
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Welcome to Northwind" }] },
          ],
        });

        const subscriber = yield* db.teamMessageBoardPostSubscriber.findFirstOrThrow({
          where: { postId: post.id },
        });

        expect(subscriber.teamMemberId).toBe(teamMember.id);
        expect(subscriber.notificationPreference).toBe("following");
        expect(subscriber.hasUnreadActivity).toBe(false);

        const feedEvent = yield* db.teamMessageBoardEvent.findFirstOrThrow({
          where: { postId: post.id },
        });

        expect(feedEvent.teamId).toBe(team.id);
        expect(feedEvent.sortPath).toBe(feedEvent.id);
        expect(feedEvent.activitySortPath).toBe(feedEvent.id);

        const activity = yield* db.teamMessageBoardActivity.findFirstOrThrow({
          where: { postId: post.id },
        });

        expect(activity.id).toBe(feedEvent.id);
        expect(activity.actorId).toBe(member.id);

        const seededTeam = yield* circleHead(team.id);

        expect(seededTeam.postCount).toBe(1);
        expect(seededTeam.eventCount).toBe(1);
        expect(seededTeam.latestActivityId).toBe(feedEvent.id);

        const jobs = yield* bgJobs.getScheduledJobs;

        expect(jobs.filter((job) => job.jobId === "sync-post-to-meilisearch")).toHaveLength(1);
        expect(jobs.filter((job) => job.jobId === "create-ai-summary-and-notify")).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: false })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps one welcome post when the seed runs twice in a posts-only General",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const member = yield* createWorkspace;
        const { team } = yield* createGeneralCircle({ memberId: member.id, kind: "posts" });

        yield* seedOwnerWelcomePost;
        yield* seedOwnerWelcomePost;

        expect(yield* db.teamMessageBoardPost.count({ where: { teamId: team.id } })).toBe(1);
        expect(yield* db.teamMessageBoardEvent.count({ where: { teamId: team.id } })).toBe(1);
        expect(yield* db.teamMessageBoardActivity.count({ where: { teamId: team.id } })).toBe(1);
        expect(yield* db.teamMessageBoardPostSubscriber.count({})).toBe(1);

        const seededTeam = yield* circleHead(team.id);

        expect(seededTeam.postCount).toBe(1);
        expect(seededTeam.eventCount).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: false })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "seeds a replacement welcome post after the first one is deleted",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const member = yield* createWorkspace;
        const { team } = yield* createGeneralCircle({ memberId: member.id, kind: "posts" });

        yield* seedOwnerWelcomePost;

        const original = yield* db.teamMessageBoardPost.findFirstOrThrow({
          where: { teamId: team.id },
        });

        yield* db.teamMessageBoardPost.delete({ where: { id: original.id } });
        yield* seedOwnerWelcomePost;

        const replacement = yield* db.teamMessageBoardPost.findFirstOrThrow({
          where: { teamId: team.id },
        });

        expect(replacement.id).not.toBe(original.id);
        expect(replacement.seeded).toBe(true);
        expect(yield* db.teamMessageBoardPost.count({ where: { teamId: team.id } })).toBe(1);
        expect(yield* db.teamMessageBoardPostSubscriber.count({})).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: false })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "stays silent when the General circle is missing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* createWorkspace;

        const exit = yield* seedOwnerWelcomePost.pipe(Effect.exit);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(yield* db.teamMessageBoardPost.count({})).toBe(0);
        expect(yield* db.teamMessageBoardPostSubscriber.count({})).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: false })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
