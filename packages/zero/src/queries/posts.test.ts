import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL, validParagraphContent } from "#__test__/index";
import { postQueries } from "#queries/posts";

interface RecentPostsContext {
  memberId: string;
  orgId: string;
  userId: string;
}

const queryRecentPosts = (ctx: RecentPostsContext, postIds: readonly string[]) =>
  runZQL(postQueries.recent.fn({ args: { postIds }, ctx }));

describe("posts.recent", () => {
  it("rejects an empty post ID list", () => {
    expect(postQueries.recent.validator?.["~standard"].validate({ postIds: [] })).toEqual(
      expect.objectContaining({ issues: expect.any(Array) }),
    );
  });

  it.effect(
    "returns requested posts only while the member retains circle access",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const requestedPostIds = [
          ALL_HANDS_LAUNCH_RETRO_POST_ID,
          FABIA_ONLY_MENTION_VISUAL_POST_ID,
          testPostId(0),
          "missing-post",
        ];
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
        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });
        const sandboxContext = {
          memberId: sandboxMember.id,
          orgId: SANDBOX_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        const brunoPosts = yield* queryRecentPosts(brunoContext, requestedPostIds);
        const fabiaPosts = yield* queryRecentPosts(fabiaContext, requestedPostIds);
        const sandboxPosts = yield* queryRecentPosts(sandboxContext, requestedPostIds);

        expect(brunoPosts.map(({ id }) => id).sort()).toEqual(
          [ALL_HANDS_LAUNCH_RETRO_POST_ID, testPostId(0)].sort(),
        );
        expect(fabiaPosts.map(({ id }) => id).sort()).toEqual(
          [ALL_HANDS_LAUNCH_RETRO_POST_ID, FABIA_ONLY_MENTION_VISUAL_POST_ID].sort(),
        );
        expect(brunoPosts.every(({ team }) => team !== undefined)).toBe(true);
        expect(sandboxPosts).toHaveLength(0);

        yield* db.teamMember.update({
          where: {
            teamId_memberId: { teamId: "cmdofvr28000rslkayemretc8", memberId: BRUNO_MEMBER_ID },
          },
          data: { disabled: true },
        });

        const postsAfterCircleAccessRemoval = yield* queryRecentPosts(
          brunoContext,
          requestedPostIds,
        );

        expect(postsAfterCircleAccessRemoval.map(({ id }) => id)).toEqual([
          ALL_HANDS_LAUNCH_RETRO_POST_ID,
        ]);

        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { deactivated: true },
        });

        const postsAfterDeactivation = yield* queryRecentPosts(brunoContext, requestedPostIds);

        expect(postsAfterDeactivation).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("posts.myUnreadActivity", () => {
  it.effect(
    "returns unmuted unread posts only for the active session membership",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const postId = testPostId(0);
        const teamMember = yield* db.teamMember.findFirstOrThrow({
          where: { memberId: BRUNO_MEMBER_ID, team: { posts: { some: { id: postId } } } },
        });
        const ctx = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        yield* db.teamMessageBoardPostSubscriber.upsert({
          where: { postId_teamMemberId: { postId, teamMemberId: teamMember.id } },
          create: {
            id: createId(),
            postId,
            teamMemberId: teamMember.id,
            notificationPreference: "default",
            hasUnreadActivity: true,
          },
          update: { hasUnreadActivity: true, notificationPreference: "default" },
        });

        const unread = yield* runZQL(postQueries.myUnreadActivity.fn({ args: undefined, ctx }));

        expect(unread).toEqual([
          expect.objectContaining({
            postId,
            hasUnreadActivity: true,
            teamMember: expect.objectContaining({ id: teamMember.id }),
          }),
        ]);

        yield* db.teamMessageBoardPostSubscriber.update({
          where: { postId_teamMemberId: { postId, teamMemberId: teamMember.id } },
          data: { notificationPreference: "muted" },
        });

        expect(yield* runZQL(postQueries.myUnreadActivity.fn({ args: undefined, ctx }))).toEqual(
          [],
        );

        yield* db.teamMessageBoardPostSubscriber.update({
          where: { postId_teamMemberId: { postId, teamMemberId: teamMember.id } },
          data: { notificationPreference: "following" },
        });

        expect(yield* runZQL(postQueries.myUnreadActivity.fn({ args: undefined, ctx }))).toEqual([
          expect.objectContaining({ postId, hasUnreadActivity: true }),
        ]);

        yield* db.teamMember.update({
          where: { id: teamMember.id },
          data: { disabled: true },
        });

        expect(yield* runZQL(postQueries.myUnreadActivity.fn({ args: undefined, ctx }))).toEqual(
          [],
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes a malformed subscriber row whose post is outside the member's circles",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const teamMember = yield* db.teamMember.findFirstOrThrow({
          where: { memberId: BRUNO_MEMBER_ID, team: { orgId: REINTERSECT_ORG_ID } },
        });
        const ctx = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        yield* db.teamMessageBoardPostSubscriber.create({
          data: {
            id: createId(),
            postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
            teamMemberId: teamMember.id,
            notificationPreference: "following",
            hasUnreadActivity: true,
          },
        });

        expect(yield* runZQL(postQueries.myUnreadActivity.fn({ args: undefined, ctx }))).toEqual(
          [],
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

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

interface SeedDecisionOptions {
  postId: string;
  participants: ReadonlyArray<{ memberId: string; role: "action_owner" | "contributor" }>;
}

const seedDecision = Effect.fn("test.seedDecision")(function* ({
  postId,
  participants,
}: SeedDecisionOptions) {
  const db = yield* PrismaService;
  const runId = createId();
  const decisionId = createId();

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: runId, postId, resultDecisionId: decisionId, status: "published" },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: decisionId,
      postId,
      sourceRunId: runId,
      titleText: `Decision ${decisionId}`,
      document: validParagraphContent,
      summaryText: `Decision ${decisionId}`,
      participants: {
        create: participants.map(({ memberId, role }, rank) => ({
          id: createId(),
          memberId,
          role,
          rank,
        })),
      },
    },
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: postId },
    data: { currentDecisionId: decisionId, latestDecisionRunId: runId },
  });

  return decisionId;
});

const myActionOwnerDecisions = (ctx: RecentPostsContext) =>
  runZQL(postQueries.myActionOwnerDecisions.fn({ args: undefined, ctx }));

describe("posts.myActionOwnerDecisions", () => {
  it.effect(
    "returns only the current decisions the member owns actions on, with post and circle",
    () =>
      Effect.gen(function* () {
        const superseded = yield* seedDecision({
          postId: testPostId(0),
          participants: [{ memberId: BRUNO_MEMBER_ID, role: "action_owner" }],
        });
        const current = yield* seedDecision({
          postId: testPostId(0),
          participants: [
            { memberId: BRUNO_MEMBER_ID, role: "action_owner" },
            { memberId: AUSTIN_MEMBER_ID, role: "contributor" },
          ],
        });
        const contributed = yield* seedDecision({
          postId: testPostId(1),
          participants: [
            { memberId: AUSTIN_MEMBER_ID, role: "action_owner" },
            { memberId: BRUNO_MEMBER_ID, role: "contributor" },
          ],
        });

        const brunoRows = yield* myActionOwnerDecisions(brunoSession);
        const austinRows = yield* myActionOwnerDecisions(austinSession);

        expect(brunoRows.map(({ decisionId }) => decisionId)).toStrictEqual([current]);
        expect(brunoRows[0]?.memberId).toBe(BRUNO_MEMBER_ID);
        expect(brunoRows[0]?.decision?.currentForPost?.id).toBe(testPostId(0));
        expect(brunoRows[0]?.decision?.currentForPost?.team?.id).toBe(FRENS_TEAM_ID);
        expect(brunoRows.map(({ decisionId }) => decisionId)).not.toContain(superseded);
        expect(austinRows.map(({ decisionId }) => decisionId)).toStrictEqual([contributed]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes decisions on posts in circles the member cannot access",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const hidden = yield* seedDecision({
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          participants: [{ memberId: BRUNO_MEMBER_ID, role: "action_owner" }],
        });
        const visible = yield* seedDecision({
          postId: testPostId(0),
          participants: [{ memberId: BRUNO_MEMBER_ID, role: "action_owner" }],
        });

        const rows = yield* myActionOwnerDecisions(brunoSession);

        expect(rows.map(({ decisionId }) => decisionId)).toStrictEqual([visible]);
        expect(rows.map(({ decisionId }) => decisionId)).not.toContain(hidden);

        yield* db.teamMember.update({
          where: { teamId_memberId: { teamId: FRENS_TEAM_ID, memberId: BRUNO_MEMBER_ID } },
          data: { disabled: true },
        });

        expect(yield* myActionOwnerDecisions(brunoSession)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const AUTHORED_BY_ME_POST_ID = "authored-by-me-post";
const AUTHORED_BY_OTHER_POST_ID = "authored-by-other-post";
const SEEDED_WELCOME_POST_ID = "authored-by-me-seeded-welcome-post";

const seedAuthoredPosts = Effect.fn("test.seedAuthoredPosts")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.createMany({
    data: [
      {
        id: AUTHORED_BY_ME_POST_ID,
        title: validParagraphContent,
        content: validParagraphContent,
        teamId: FRENS_TEAM_ID,
        authorId: BRUNO_MEMBER_ID,
        createdAt: new Date("2200-01-01T00:00:00.000Z"),
      },
      {
        id: AUTHORED_BY_OTHER_POST_ID,
        title: validParagraphContent,
        content: validParagraphContent,
        teamId: FRENS_TEAM_ID,
        authorId: AUSTIN_MEMBER_ID,
        createdAt: new Date("2200-01-02T00:00:00.000Z"),
      },
    ],
  });
});

const seedWelcomePost = Effect.fn("test.seedWelcomePost")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: SEEDED_WELCOME_POST_ID,
      title: validParagraphContent,
      content: validParagraphContent,
      teamId: FRENS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      seeded: true,
      createdAt: new Date("2200-01-03T00:00:00.000Z"),
    },
  });
});

const authoredByMePosts = (ctx: RecentPostsContext, limit: number) =>
  runZQL(postQueries.authoredByMe.fn({ args: { limit }, ctx }));

describe("posts.authoredByMe", () => {
  it.effect(
    "returns the member's own newest posts and never another member's",
    () =>
      Effect.gen(function* () {
        yield* seedAuthoredPosts();

        const brunoPosts = yield* authoredByMePosts(brunoSession, 2);
        const austinPosts = yield* authoredByMePosts(austinSession, 2);

        expect(brunoPosts).toHaveLength(2);
        expect(brunoPosts.map(({ id }) => id)).toContain(AUTHORED_BY_ME_POST_ID);
        expect(brunoPosts.map(({ id }) => id)).not.toContain(AUTHORED_BY_OTHER_POST_ID);
        expect(brunoPosts.every(({ authorId }) => authorId === BRUNO_MEMBER_ID)).toBe(true);
        expect(austinPosts.map(({ id }) => id)).toContain(AUTHORED_BY_OTHER_POST_ID);
        expect(austinPosts.map(({ id }) => id)).not.toContain(AUTHORED_BY_ME_POST_ID);
        expect(austinPosts.every(({ authorId }) => authorId === AUSTIN_MEMBER_ID)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "caps the result at the requested limit",
    () =>
      Effect.gen(function* () {
        yield* seedAuthoredPosts();

        expect((yield* authoredByMePosts(brunoSession, 1)).map(({ id }) => id)).toStrictEqual([
          AUTHORED_BY_ME_POST_ID,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "omits a seeded post authored by the member",
    () =>
      Effect.gen(function* () {
        yield* seedAuthoredPosts();
        yield* seedWelcomePost();

        const brunoPosts = yield* authoredByMePosts(brunoSession, 10);

        expect(brunoPosts.map(({ id }) => id)).not.toContain(SEEDED_WELCOME_POST_ID);
        expect(brunoPosts.every(({ seeded }) => seeded === false)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "still returns the member's own posts when a seeded post shares the circle",
    () =>
      Effect.gen(function* () {
        yield* seedAuthoredPosts();
        yield* seedWelcomePost();

        expect((yield* authoredByMePosts(brunoSession, 1)).map(({ id }) => id)).toStrictEqual([
          AUTHORED_BY_ME_POST_ID,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const LINKED_RESOURCE_REF = "linear:issue:PLT-418";
const DISMISSED_LINKED_REF = "github:pr:reintersect/dashboard#1612";
const TOMBSTONE_REF = "linear:issue:PLT-77";

const seedPostResources = Effect.fn("test.seedPostResources")(function* () {
  const db = yield* PrismaService;

  yield* db.connectorResource.createMany({
    data: [
      {
        organizationId: REINTERSECT_ORG_ID,
        provider: "Linear",
        id: "decision-linked-resource",
        externalRef: LINKED_RESOURCE_REF,
        url: "https://linear.app/reintersect/issue/PLT-418",
        title: "Ledger the resources block",
        description: "",
        state: "In Progress",
        details: { _tag: "linear", identifier: "PLT-418" },
      },
      {
        organizationId: REINTERSECT_ORG_ID,
        provider: "Github",
        id: "decision-dismissed-resource",
        externalRef: DISMISSED_LINKED_REF,
        url: "https://github.com/reintersect/dashboard/pull/1612",
        title: "Resource rows",
        description: "",
        details: { _tag: "github", repositoryFullName: "reintersect/dashboard", number: 1612 },
      },
      {
        organizationId: REINTERSECT_ORG_ID,
        provider: "Linear",
        externalRef: TOMBSTONE_REF,
        url: "https://linear.app/reintersect/issue/PLT-77",
        title: "Linear issue PLT-77",
        description: "",
        details: { _tag: "linear", identifier: "PLT-77" },
      },
    ],
  });

  yield* db.postResource.createMany({
    data: [
      {
        organizationId: REINTERSECT_ORG_ID,
        postId: testPostId(0),
        provider: "Linear",
        externalRef: LINKED_RESOURCE_REF,
        boundBy: "post",
      },
      {
        organizationId: REINTERSECT_ORG_ID,
        postId: testPostId(0),
        provider: "Github",
        externalRef: DISMISSED_LINKED_REF,
        boundBy: "tool",
        dismissedAt: new Date("2026-09-20T10:00:00.000Z"),
        dismissedById: BRUNO_MEMBER_ID,
      },
      {
        organizationId: REINTERSECT_ORG_ID,
        postId: testPostId(0),
        provider: "Linear",
        externalRef: TOMBSTONE_REF,
        boundBy: "dismissed",
        dismissedAt: new Date("2026-09-20T11:00:00.000Z"),
        dismissedById: BRUNO_MEMBER_ID,
      },
    ],
  });
});

const postResources = (ctx: RecentPostsContext, postId: string) =>
  runZQL(postQueries.thisPost.fn({ args: { postId }, ctx })).pipe(
    Effect.map((post) => post?.resources ?? []),
  );

describe("posts.thisPost resources", () => {
  it.effect(
    "returns only the resources that were never dismissed",
    () =>
      Effect.gen(function* () {
        yield* seedPostResources();

        const rows = yield* postResources(brunoSession, testPostId(0));

        expect(rows.map(({ externalRef }) => externalRef)).toStrictEqual([LINKED_RESOURCE_REF]);
        expect(rows[0]?.resource).toMatchObject({
          externalRef: LINKED_RESOURCE_REF,
          title: "Ledger the resources block",
          state: "In Progress",
          url: "https://linear.app/reintersect/issue/PLT-418",
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns the current decision's resources in rank order with their connector rows",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedPostResources();
        const decisionId = yield* seedDecision({ postId: testPostId(0), participants: [] });
        yield* db.teamMessageBoardPostDecisionResource.createMany({
          data: [
            {
              decisionId,
              organizationId: REINTERSECT_ORG_ID,
              provider: "Github",
              externalRef: DISMISSED_LINKED_REF,
              connectorResourceId: "decision-dismissed-resource",
              label: "Resource rows",
              url: "https://github.com/reintersect/dashboard/pull/1612",
              coverage: "complete",
              citationCount: 0,
              rank: 2,
            },
            {
              decisionId,
              organizationId: REINTERSECT_ORG_ID,
              provider: "Linear",
              externalRef: LINKED_RESOURCE_REF,
              connectorResourceId: "decision-linked-resource",
              label: "Ledger the resources block",
              url: "https://linear.app/reintersect/issue/PLT-418",
              coverage: "complete",
              citationCount: 3,
              rank: 1,
            },
          ],
        });

        const post = yield* runZQL(
          postQueries.thisPost.fn({ args: { postId: testPostId(0) }, ctx: brunoSession }),
        );
        const resources = post?.currentDecision?.resources ?? [];

        expect(
          resources.map(({ externalRef, citationCount }) => [externalRef, citationCount]),
        ).toStrictEqual([
          [LINKED_RESOURCE_REF, 3],
          [DISMISSED_LINKED_REF, 0],
        ]);
        expect(resources[0]?.resource?.title).toBe("Ledger the resources block");
        expect(resources[1]?.resource?.url).toBe(
          "https://github.com/reintersect/dashboard/pull/1612",
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing to a member outside the circle of the conversation",
    () =>
      Effect.gen(function* () {
        yield* seedPostResources();

        const rows = yield* postResources(
          { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
          testPostId(0),
        );

        expect(rows).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("posts.authoredInGeneralByMe", () => {
  it.effect(
    "finds the member's own conversation in General, never a seeded one or one elsewhere",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const inGeneral = () =>
          runZQL(postQueries.authoredInGeneralByMe.fn({ args: {}, ctx: brunoSession }));

        yield* db.teamMessageBoardPost.update({
          where: { id: testPostId(0) },
          data: { authorId: BRUNO_MEMBER_ID, seeded: false },
        });

        expect(yield* inGeneral()).toBeUndefined();

        yield* db.team.update({ where: { id: FRENS_TEAM_ID }, data: { slug: "general" } });

        expect((yield* inGeneral())?.authorId).toBe(BRUNO_MEMBER_ID);

        yield* db.teamMessageBoardPost.updateMany({
          where: { teamId: FRENS_TEAM_ID, authorId: BRUNO_MEMBER_ID },
          data: { seeded: true },
        });

        expect(yield* inGeneral()).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
