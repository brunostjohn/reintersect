import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect } from "effect";
import {
  createContentWithPersonMention,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { commentServerMutators } from "#mutations/server/comment";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

interface CreateReplyOptions {
  id: string;
  internal?: boolean;
  internalDefault?: boolean;
  repliesToId?: string;
}

const createReply = ({ id, internal, internalDefault, repliesToId }: CreateReplyOptions) => {
  const now = Date.now();

  return runMutator(commentServerMutators.create, {
    args: {
      id,
      postId: testPostId(0),
      content: createContentWithPersonMention(AUSTIN_MEMBER_ID),
      createdAt: now,
      eventId: createUlid(now),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
      internal,
      internalDefault,
      repliesToId,
    },
    ctx,
  });
};

describe("[zero.server] comment.create internal replies", () => {
  it.effect(
    "persists the flag, stays searchable, notifies circle members and captures the event",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        const id = createId();

        yield* createReply({ id, internal: true });

        const stored = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id } });
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: testPostId(0) },
        });
        const jobs = yield* bgJobs.getScheduledJobs;
        const captured = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "internal_reply_created",
        );

        expect(stored.internal).toBe(true);
        expect(
          jobs.filter((job) => job.jobId === "sync-comment-to-meilisearch").map((j) => j.payload),
        ).toEqual([{ commentId: id }]);
        expect(
          jobs.filter((job) => job.jobId === "create-comment-notifications").map((j) => j.payload),
        ).toEqual([
          {
            actorId: BRUNO_MEMBER_ID,
            commentId: id,
            mentionedMemberIds: [AUSTIN_MEMBER_ID],
            repliesToId: undefined,
          },
        ]);
        expect(captured).toHaveLength(1);
        expect(captured[0]?.properties).toMatchObject({ target_circle_id: post.teamId });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps ordinary replies searchable without the internal event",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        const id = createId();

        yield* createReply({ id });

        const stored = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id } });
        const syncJobs = (yield* bgJobs.getScheduledJobs).filter(
          (job) => job.jobId === "sync-comment-to-meilisearch",
        );
        const captured = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "internal_reply_created",
        );

        expect(stored.internal).toBe(false);
        expect(syncJobs.map((job) => job.payload)).toEqual([{ commentId: id }]);
        expect(captured).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a reply under an internal reply internal and captures the event for it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const parentId = createId();
        const id = createId();

        yield* createReply({ id: parentId, internal: true });
        yield* createReply({ id, internal: false, repliesToId: parentId });

        const stored = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id } });
        const captured = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "internal_reply_created",
        );

        expect(stored).toMatchObject({ repliesToId: parentId, internal: true });
        expect(captured).toHaveLength(2);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] comment.create agent-thread internal default", () => {
  it.effect(
    "reports whether a reply kept the default from the committed flag",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        const keptId = createId();
        const switchedOffId = createId();
        const ordinaryId = createId();

        yield* createReply({ id: keptId, internal: true, internalDefault: true });
        yield* createReply({ id: switchedOffId, internal: false, internalDefault: true });
        yield* createReply({ id: ordinaryId, internal: true });

        const captured = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "message_board_post_comment_created",
        );
        const propertiesFor = (commentId: string) =>
          captured.find(({ properties }) => properties?.comment_id === commentId)?.properties;

        expect(propertiesFor(keptId)).toMatchObject({ internal_default: "kept" });
        expect(propertiesFor(switchedOffId)).toMatchObject({ internal_default: "switched_off" });
        expect(propertiesFor(ordinaryId)).toBeDefined();
        expect(propertiesFor(ordinaryId)).not.toHaveProperty("internal_default");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] comment.edit internal replies", () => {
  it.effect(
    "resyncs search when editing an internal reply",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(0),
            authorId: BRUNO_MEMBER_ID,
            content: validParagraphContent,
            internal: true,
          },
        });

        yield* runMutator(commentServerMutators.edit, {
          args: { id: comment.id, content: validParagraphContent },
          ctx,
        });

        const jobs = yield* bgJobs.getScheduledJobs;

        expect(
          jobs.filter((job) => job.jobId === "sync-comment-to-meilisearch").map((j) => j.payload),
        ).toEqual([{ commentId: comment.id }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});
