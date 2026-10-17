import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { updateTeamHead } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { NotificationKeys } from "@reintersect/effect/schema";
import { PosthogTest, RecentActivityTest } from "@reintersect/effect/test";
import {
  documentNode,
  makeAgentBlockNode,
  paragraphNode,
  reintersectMentionNode,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Exit } from "effect";
import {
  createContentWithFile,
  createContentWithPersonMention,
  createFileUpload,
  createServerTestLayer,
  emptyContent,
  expectParseError,
  filePlaceholderContent,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { commentServerMutators } from "#mutations/server/comment";
import { postServerMutators } from "#mutations/server/post";

const EVENT_TEST_TIME = Date.now();

const validTitleContent = {
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text: "Test Post" }] }],
};

// assertPostIdValid requires: id.length - 9 === slugifiedTitle.length, last 8 chars alphanumeric
// "Test Post" slugifies to "test-post" (9 chars), so id must be 18 chars
const TEST_POST_ID = "test-post-a1b2c3d4";

const ampersandTitleContent = {
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text: "Test & Post" }] }],
};

const tableCell = (text: string) => ({
  type: "tableCell",
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
  content: [textParagraphNode(text)],
});

const tableNode = (...texts: string[]) => ({
  type: "table",
  content: [{ type: "tableRow", content: texts.map(tableCell) }],
});

const TWO_TABLES_CONTENT = documentNode([
  textParagraphNode("The revenue"),
  tableNode("Revenue", "10"),
  textParagraphNode("Then the costs"),
  tableNode("Cost", "4"),
]);

describe("[zero.server] post.clearUnreadActivity", () => {
  it.effect(
    "marks post activity and notifications read and schedules push dismissal",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const backgroundJobs = yield* BackgroundJobsTest;

        const activityId = createUlid(EVENT_TEST_TIME);
        const postId = createId();
        const notificationId = "server-post-read-notification";

        yield* db.teamMessageBoardPost.create({
          data: {
            authorId: FABIA_MEMBER_ID,
            content: {},
            id: postId,
            teamId: FRENS_TEAM_ID,
            title: {},
          },
        });
        yield* db.teamMessageBoardEvent.create({
          data: {
            activitySortPath: activityId,
            id: activityId,
            postId,
            sortPath: activityId,
            teamId: FRENS_TEAM_ID,
          },
        });
        yield* db.notification.create({
          data: {
            activeEpisodeGroupId: postId,
            body: "Unread post activity",
            data: {},
            id: notificationId,
            memberId: BRUNO_MEMBER_ID,
            notificationType: "new-post-activity",
            readKeys: [NotificationKeys.post(postId)],
          },
        });

        yield* runMutator(postServerMutators.clearUnreadActivity, {
          args: { id: createId(), postId, throughActivityId: activityId },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(
          yield* db.notification.findUniqueOrThrow({
            where: { id: notificationId },
            select: { activeEpisodeGroupId: true, isRead: true },
          }),
        ).toEqual({ activeEpisodeGroupId: null, isRead: true });
        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "queue-push-notification-dismissals",
            payload: { ids: [notificationId], userId: BRUNO_USER_ID },
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});

describe("[zero.server] post.create", () => {
  it.effect(
    "records the created post in the author's recent activity",
    Effect.fn(
      function* () {
        const recentActivity = yield* RecentActivityTest;

        yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            id: TEST_POST_ID,
            title: validTitleContent,
            content: validParagraphContent,
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(yield* recentActivity.getRecorded).toMatchObject([
          { memberId: BRUNO_MEMBER_ID, entry: { kind: "postCreated", postId: TEST_POST_ID } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "schedules the tool link binding for the new post",
    Effect.fn(
      function* () {
        const backgroundJobs = yield* BackgroundJobsTest;

        yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            id: TEST_POST_ID,
            title: validTitleContent,
            content: validParagraphContent,
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const binding = (yield* backgroundJobs.getScheduledJobs).filter(
          (job) => job.jobId === "bind-post-resources",
        );

        expect(binding).toHaveLength(1);
        expect(binding[0]?.payload).toEqual({ postId: TEST_POST_ID });
        expect(binding[0]?.options).toMatchObject({
          delay: 2000,
          deduplication: {
            id: `bind-post-resources:${TEST_POST_ID}`,
            ttl: 2000,
            extend: true,
            replace: true,
          },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "orders activity after the locked circle head",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const circleHead = createUlid(EVENT_TEST_TIME + 10_000);
        const rawEventId = createUlid(EVENT_TEST_TIME);

        yield* updateTeamHead({ teamId: FRENS_TEAM_ID, data: { latestActivityId: circleHead } });

        yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: rawEventId,
            id: TEST_POST_ID,
            title: validTitleContent,
            content: validParagraphContent,
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const feedEvent = yield* db.teamMessageBoardEvent.findUniqueOrThrow({
          where: { postId: TEST_POST_ID },
        });
        const activity = yield* db.teamMessageBoardActivity.findUniqueOrThrow({
          where: { id: feedEvent.id },
        });

        expect(feedEvent.id > circleHead).toBe(true);
        expect(feedEvent.id).not.toBe(rawEventId);
        expect(activity.id).toBe(feedEvent.id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects mentions in post titles",
    Effect.fn(
      function* () {
        const result = yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            id: TEST_POST_ID,
            title: {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [
                    {
                      type: "mention",
                      attrs: { id: BRUNO_MEMBER_ID, itemType: "person", text: "Bruno" },
                    },
                  ],
                },
              ],
            },
            content: validParagraphContent,
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expectParseError(result, "Mentions are not allowed in post titles");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with ParseError for empty content",
    Effect.fn(
      function* () {
        const result = yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            id: TEST_POST_ID,
            title: validTitleContent,
            content: emptyContent,
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expectParseError(result, "Content is empty");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with ParseError for content with placeholder nodes",
    Effect.fn(
      function* () {
        const result = yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            id: TEST_POST_ID,
            title: validTitleContent,
            content: filePlaceholderContent,
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expectParseError(result, "Content has placeholder nodes");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should subscribe the post creator to top-level replies",
    Effect.fn(
      function* () {
        yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            id: TEST_POST_ID,
            title: validTitleContent,
            content: validParagraphContent,
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const db = yield* PrismaService;
        const subscribers = yield* db.teamMessageBoardPostSubscriber.findMany({
          where: {
            postId: TEST_POST_ID,
            teamMember: {
              memberId: BRUNO_MEMBER_ID,
              teamId: FRENS_TEAM_ID,
            },
          },
        });

        expect(subscribers).toHaveLength(1);
        expect(subscribers[0]).toMatchObject({
          notificationPreference: "following",
          lastSeenReplyId: null,
          lastSeenReplyTime: null,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should succeed and associate uploads on valid content with file nodes",
    Effect.fn(
      function* () {
        const fileUpload = yield* createFileUpload({ memberId: BRUNO_MEMBER_ID });

        const result = yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            id: TEST_POST_ID,
            title: validTitleContent,
            content: createContentWithFile(fileUpload.id),
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isSuccess(result)).toBe(true);

        const db = yield* PrismaService;
        const updated = yield* db.fileUpload.findUnique({ where: { id: fileUpload.id } });
        expect(updated?.uploadLocation).toBe("Post");
        expect(updated?.locationId).toBe(TEST_POST_ID);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should accept an id derived from an entity-decoded title",
    Effect.fn(
      function* () {
        const result = yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            // "Test & Post" slugifies to "test-and-post" (13 chars) now that entities are decoded
            id: "test-and-post-a1b2c3d4",
            title: ampersandTitleContent,
            content: validParagraphContent,
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isSuccess(result)).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should reject a pre-entity-decoding id now that the legacy derivation is gone",
    Effect.fn(
      function* () {
        const result = yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            id: "test-andamp-post-a1b2c3d4",
            title: ampersandTitleContent,
            content: validParagraphContent,
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should reject an id that matches neither title derivation",
    Effect.fn(
      function* () {
        const result = yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            // "test-post-oops" is 14 chars; the decoded derivation is 13
            id: "test-post-oops-a1b2c3d4",
            title: ampersandTitleContent,
            content: validParagraphContent,
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should create a post when analytics capture fails",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;
        yield* posthog.failCaptures;

        const result = yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            id: TEST_POST_ID,
            title: validTitleContent,
            content: validParagraphContent,
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isSuccess(result)).toBe(true);

        const db = yield* PrismaService;
        const post = yield* db.teamMessageBoardPost.findUnique({ where: { id: TEST_POST_ID } });
        expect(post).toBeDefined();

        const [captureAttempt] = yield* posthog.getCaptureAttempts;
        expect(captureAttempt).toMatchObject({
          event: "message_board_post_created",
          properties: { post_id: TEST_POST_ID },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect.each([
    { tables: 0, content: validParagraphContent },
    { tables: 2, content: TWO_TABLES_CONTENT },
  ])("captures table_count $tables when the post is created", ({ tables, content }) =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* runMutator(postServerMutators.create, {
        args: {
          createdAt: EVENT_TEST_TIME,
          eventId: createUlid(EVENT_TEST_TIME),
          id: TEST_POST_ID,
          title: validTitleContent,
          content,
          teamSlug: "frens",
        },
        ctx: {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        },
      });

      const created = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "message_board_post_created",
      );

      expect(created).toHaveLength(1);
      expect(created[0]?.properties).toMatchObject({ post_id: TEST_POST_ID, table_count: tables });
    }).pipe(
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should schedule the activation marketing job on post create",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            id: TEST_POST_ID,
            title: validTitleContent,
            content: validParagraphContent,
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const activationJobs = jobs.filter(
          (job) => job.jobId === "record-user-activation-in-marketing",
        );

        expect(activationJobs).toHaveLength(1);
        expect(activationJobs[0]?.payload).toEqual({
          userId: BRUNO_USER_ID,
          milestone: "posted",
        });
        expect(activationJobs[0]?.idempotencyKey).toBe(`activation-posted-${BRUNO_USER_ID}`);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should pass creation-time mention recipients to the AI summary job",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            id: TEST_POST_ID,
            title: validTitleContent,
            content: createContentWithPersonMention(AUSTIN_MEMBER_ID),
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const summaryJobs = jobs.filter((job) => job.jobId === "create-ai-summary-and-notify");

        expect(summaryJobs).toHaveLength(1);
        expect(summaryJobs[0]?.payload).toEqual({
          teamId: FRENS_TEAM_ID,
          postId: TEST_POST_ID,
          userId: BRUNO_USER_ID,
          orgId: REINTERSECT_ORG_ID,
          mentionedMemberIds: [AUSTIN_MEMBER_ID],
        });
        expect(summaryJobs[0]?.idempotencyKey).toBe(TEST_POST_ID);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "schedules an explicit circle agent turn at the top level for a post that mentions it",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            id: TEST_POST_ID,
            title: validTitleContent,
            content: documentNode([
              paragraphNode([reintersectMentionNode(), textNode(" what did we ship last week?")]),
            ]),
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const turns = (yield* bgJobs.getScheduledJobs).filter(
          (job) => job.jobId === "circle-agent-turn",
        );
        const created = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "message_board_post_created",
        );

        expect(turns).toStrictEqual([
          {
            jobId: "circle-agent-turn",
            payload: {
              postId: TEST_POST_ID,
              sourceReplyId: null,
              triggeredByMemberId: BRUNO_MEMBER_ID,
              mode: "explicit",
              repliesToId: null,
            },
            idempotencyKey: `circle-agent-post-${TEST_POST_ID}`,
            options: { attempts: 2, backoff: { type: "exponential", delay: 5000, jitter: 0.2 } },
          },
        ]);
        expect(created).toMatchObject([
          { properties: { post_id: TEST_POST_ID, circle_agent_trigger: "explicit" } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "schedules no circle agent turn for a post without a mention",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            id: TEST_POST_ID,
            title: validTitleContent,
            content: validParagraphContent,
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const [created] = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "message_board_post_created",
        );

        expect(jobs.filter((job) => job.jobId === "circle-agent-turn")).toEqual([]);
        expect(created?.properties).not.toHaveProperty("circle_agent_trigger");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a conversation containing an agent block and writes nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        const result = yield* runMutator(postServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            id: TEST_POST_ID,
            title: validTitleContent,
            content: documentNode([
              textParagraphNode("Drafting a decision"),
              makeAgentBlockNode({ kind: "decision", id: createId() }),
            ]),
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);
        const stored = yield* db.teamMessageBoardPost.findUnique({ where: { id: TEST_POST_ID } });

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              argumentName: "content",
              message: "Only Reintersect can add a run or decision block",
            }),
          ),
        );
        expect(stored).toBeNull();
        expect(yield* bgJobs.getScheduledJobs).toEqual([]);
        expect(yield* posthog.getCapturedEvents).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const brunoDeleteCtx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const replyWithUploads = Effect.gen(function* () {
  const commentId = createId();

  const created = yield* runMutator(commentServerMutators.create, {
    args: {
      id: commentId,
      postId: testPostId(0),
      content: validParagraphContent,
      createdAt: EVENT_TEST_TIME,
      eventId: createUlid(EVENT_TEST_TIME),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
    },
    ctx: brunoDeleteCtx,
  }).pipe(Effect.exit);
  expect(Exit.isSuccess(created)).toBe(true);

  const postUpload = yield* createFileUpload({ uploadLocation: "Post", locationId: testPostId(0) });
  const commentUpload = yield* createFileUpload({
    uploadLocation: "Comment",
    locationId: commentId,
  });

  return { commentId, postUpload, commentUpload };
});

describe("[zero.server] post.delete", () => {
  it.effect(
    "should capture post deleted analytics with team id as circle id",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        const result = yield* runMutator(postServerMutators.delete, {
          args: { postId: testPostId(0), teamSlug: "frens" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isSuccess(result)).toBe(true);

        const events = yield* posthog.getCapturedEvents;
        const deletedEvent = events.find((event) => event.event === "message_board_post_deleted");

        expect(deletedEvent).toMatchObject({
          groups: {
            team: FRENS_TEAM_ID,
          },
          properties: {
            circle_id: FRENS_TEAM_ID,
            post_id: testPostId(0),
          },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should mark uploads as MarkedForDeletion on post.delete",
    Effect.fn(
      function* () {
        const fileUpload = yield* createFileUpload({
          uploadLocation: "Post",
          locationId: testPostId(0),
        });

        const result = yield* runMutator(postServerMutators.delete, {
          args: { postId: testPostId(0), teamSlug: "frens" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isSuccess(result)).toBe(true);

        const db = yield* PrismaService;
        const updated = yield* db.fileUpload.findUnique({ where: { id: fileUpload.id } });
        expect(updated?.status).toBe("MarkedForDeletion");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should mark comment-attached uploads as MarkedForDeletion when post is deleted",
    Effect.fn(
      function* () {
        // Comments cascade-delete with the post at the DB level, so their
        // uploads are unreachable by the time post.delete runs unless we
        // snapshot them first. This guards against the regression.
        const db = yield* PrismaService;

        yield* db.team.update({ where: { id: FRENS_TEAM_ID }, data: { kind: "posts" } });

        const { postUpload, commentUpload } = yield* replyWithUploads;

        const result = yield* runMutator(postServerMutators.delete, {
          args: { postId: testPostId(0), teamSlug: "frens" },
          ctx: brunoDeleteCtx,
        }).pipe(Effect.exit);
        expect(Exit.isSuccess(result)).toBe(true);

        const updatedPost = yield* db.fileUpload.findUnique({ where: { id: postUpload.id } });
        const updatedComment = yield* db.fileUpload.findUnique({ where: { id: commentUpload.id } });
        expect(updatedPost?.status).toBe("MarkedForDeletion");
        expect(updatedComment?.status).toBe("MarkedForDeletion");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps the uploads of chat messages it returns to the stream",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { commentId, postUpload, commentUpload } = yield* replyWithUploads;

        const result = yield* runMutator(postServerMutators.delete, {
          args: { postId: testPostId(0), teamSlug: "frens" },
          ctx: brunoDeleteCtx,
        }).pipe(Effect.exit);
        expect(Exit.isSuccess(result)).toBe(true);

        const message = yield* db.teamMessageBoardPostComment.findUnique({
          where: { id: commentId },
        });
        const updatedPost = yield* db.fileUpload.findUnique({ where: { id: postUpload.id } });
        const updatedComment = yield* db.fileUpload.findUnique({ where: { id: commentUpload.id } });
        expect(message).toMatchObject({ postId: null, teamId: FRENS_TEAM_ID });
        expect(updatedPost?.status).toBe("MarkedForDeletion");
        expect(updatedComment?.status).toBe("Uploaded");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const DISMISS_LINKED_REF = "linear:issue:PLT-418";
const DISMISS_LINKED_URL = "https://linear.app/reintersect/issue/PLT-418";
const DISMISS_RELATED_REF = "github:pr:reintersect/dashboard#1612";
const DISMISS_RELATED_URL = "https://github.com/reintersect/dashboard/pull/1612";

const brunoResourceCtx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const dismissResource = (externalRef: string, provider: "Github" | "Linear", url: string) =>
  runMutator(postServerMutators.dismissResource, {
    args: {
      id: createId(),
      postId: testPostId(0),
      provider,
      externalRef,
      url,
      title: "Ledger the resources block",
    },
    ctx: brunoResourceCtx,
  });

describe("[zero.server] post.dismissResource", () => {
  it.effect(
    "captures the dismissal of a linked resource against the circle of the conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* db.connectorResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Linear",
            externalRef: DISMISS_LINKED_REF,
            url: DISMISS_LINKED_URL,
            title: "Ledger the resources block",
            description: "",
            details: { _tag: "linear", identifier: "PLT-418" },
          },
        });
        yield* db.postResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            postId: testPostId(0),
            provider: "Linear",
            externalRef: DISMISS_LINKED_REF,
            boundBy: "post",
          },
        });

        yield* dismissResource(DISMISS_LINKED_REF, "Linear", DISMISS_LINKED_URL);

        const events = yield* posthog.getCapturedEvents;

        expect(events.find(({ event }) => event === "post_resource_dismissed")).toMatchObject({
          groups: { team: FRENS_TEAM_ID },
          properties: {
            circle_id: FRENS_TEAM_ID,
            post_id: testPostId(0),
            provider: "Linear",
            group: "linked",
          },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures the dismissal of a related resource that only leaves a tombstone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* dismissResource(DISMISS_RELATED_REF, "Github", DISMISS_RELATED_URL);

        const events = yield* posthog.getCapturedEvents;
        const resource = yield* db.postResource.findFirstOrThrow({
          where: { postId: testPostId(0), externalRef: DISMISS_RELATED_REF },
        });

        const record = yield* db.connectorResource.findFirstOrThrow({
          where: { organizationId: REINTERSECT_ORG_ID, externalRef: DISMISS_RELATED_REF },
        });

        expect(events.find(({ event }) => event === "post_resource_dismissed")).toMatchObject({
          properties: { provider: "Github", group: "related" },
        });
        expect(resource.boundBy).toBe("dismissed");
        expect(record).toMatchObject({
          provider: "Github",
          title: "Ledger the resources block",
          url: DISMISS_RELATED_URL,
          syncedAt: null,
          details: { _tag: "github", repositoryFullName: "reintersect/dashboard", number: 1612 },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "dismisses the resource even when the analytics capture fails",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* posthog.failCaptures;

        const result = yield* dismissResource(
          DISMISS_RELATED_REF,
          "Github",
          DISMISS_RELATED_URL,
        ).pipe(Effect.exit);

        expect(Exit.isSuccess(result)).toBe(true);
        expect(
          yield* db.postResource.count({
            where: { postId: testPostId(0), externalRef: DISMISS_RELATED_REF },
          }),
        ).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "asks the connector comment to drop the mention the dismissal removed",
    Effect.fn(
      function* () {
        const backgroundJobs = yield* BackgroundJobsTest;

        yield* dismissResource(DISMISS_RELATED_REF, "Github", DISMISS_RELATED_URL);

        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "write-back-connector-context",
            payload: {
              organizationId: REINTERSECT_ORG_ID,
              trigger: { _tag: "postLink", provider: "github", externalRef: DISMISS_RELATED_REF },
              memoryIds: [],
            },
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] post.restoreResource", () => {
  it.effect(
    "removes the tombstone a dismissal left behind",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* dismissResource(DISMISS_RELATED_REF, "Github", DISMISS_RELATED_URL);

        yield* runMutator(postServerMutators.restoreResource, {
          args: {
            postId: testPostId(0),
            provider: "Github",
            externalRef: DISMISS_RELATED_REF,
          },
          ctx: brunoResourceCtx,
        });

        expect(
          yield* db.postResource.count({
            where: { postId: testPostId(0), externalRef: DISMISS_RELATED_REF },
          }),
        ).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
