import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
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

const createGeneralCircle = Effect.fn("test.createGeneralCircle")(function* (memberId: string) {
  const db = yield* PrismaService;

  const team = yield* db.team.create({
    data: {
      id: createId(),
      name: "General",
      slug: "general",
      emoji: "💬",
      orgId: ORGANIZATION_ID,
      visibility: "public",
    },
  });

  const teamMember = yield* db.teamMember.create({
    data: { id: createId(), teamId: team.id, memberId, role: "owner" },
  });

  return { team, teamMember };
});

const seedOwnerWelcomePost = seedWelcomePost({
  organizationId: ORGANIZATION_ID,
  workspaceName: WORKSPACE_NAME,
  ownerUserId: USER_ID,
});

describe("workspace.seedWelcomePost", () => {
  it.effect(
    "publishes the welcome post in the General circle and subscribes the owner",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const member = yield* createWorkspace;
        const { team, teamMember } = yield* createGeneralCircle(member.id);

        yield* seedOwnerWelcomePost;

        const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
          where: { teamId: team.id },
        });

        expect(post.authorId).toBe(member.id);
        expect(post.seeded).toBe(true);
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

        const seededTeam = yield* db.team.findUniqueOrThrow({ where: { id: team.id } });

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
    "keeps one welcome post when the seed runs twice",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const member = yield* createWorkspace;
        const { team } = yield* createGeneralCircle(member.id);

        yield* seedOwnerWelcomePost;
        yield* seedOwnerWelcomePost;

        expect(yield* db.teamMessageBoardPost.count({ where: { teamId: team.id } })).toBe(1);
        expect(yield* db.teamMessageBoardEvent.count({ where: { teamId: team.id } })).toBe(1);
        expect(yield* db.teamMessageBoardActivity.count({ where: { teamId: team.id } })).toBe(1);
        expect(yield* db.teamMessageBoardPostSubscriber.count({})).toBe(1);

        const seededTeam = yield* db.team.findUniqueOrThrow({ where: { id: team.id } });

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
        const { team } = yield* createGeneralCircle(member.id);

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
