import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Exit, Layer } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { commentServerMutators } from "#mutations/server/comment";
import {
  evidenceKeys,
  FailingStorySchedulerLive,
  purgedEvidence,
} from "#mutations/server/stories/testFixtures";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };
const austinCtx = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };

const NOT_ALLOWED = Exit.fail(
  new NotAllowedException({ message: "Only the author or a circle admin can delete this reply" }),
);

interface CreateReplyOptions {
  ctx: typeof brunoCtx;
  repliesToId?: string;
}

const createReply = Effect.fn("test.createReply")(function* ({
  ctx,
  repliesToId,
}: CreateReplyOptions) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(commentServerMutators.create, {
    args: {
      id,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      content: validParagraphContent,
      repliesToId,
      createdAt,
      eventId: createUlid(createdAt),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
    },
    ctx,
  });

  return id;
});

const deleteReply = (id: string, ctx: typeof brunoCtx) =>
  runMutator(commentServerMutators.delete, { args: { id }, ctx }).pipe(Effect.exit);

const deletionEffects = (commentId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const jobs = yield* BackgroundJobsTest;
    const posthog = yield* PosthogTest;

    const comment = yield* db.teamMessageBoardPostComment.findUnique({ where: { id: commentId } });
    const scheduled = yield* jobs.getScheduledJobs;
    const events = yield* posthog.getCapturedEvents;

    return {
      comment,
      removals: scheduled.filter(
        (job) =>
          job.jobId === "remove-comment-subtree-artifacts" &&
          job.payload.commentIds.includes(commentId),
      ),
      deleted: events
        .filter(({ event }) => event === "message_board_post_comment_deleted")
        .map(({ properties }) => properties),
    };
  });

describe("[zero.server] comment.delete moderation", () => {
  it.effect(
    "lets the author delete their own reply and subreply",
    Effect.fn(
      function* () {
        const replyId = yield* createReply({ ctx: fabiaCtx });
        const subreplyId = yield* createReply({ ctx: fabiaCtx, repliesToId: replyId });

        const subreplyExit = yield* deleteReply(subreplyId, fabiaCtx);
        const replyExit = yield* deleteReply(replyId, fabiaCtx);
        const { comment, removals, deleted } = yield* deletionEffects(replyId);

        expect(Exit.isSuccess(subreplyExit)).toBe(true);
        expect(Exit.isSuccess(replyExit)).toBe(true);
        expect(comment).toBeNull();
        expect(removals).toHaveLength(1);
        expect(deleted).toMatchObject([
          {
            comment_id: subreplyId,
            post_id: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            deleted_by: "author",
            circle_id: ALL_HANDS_TEAM_ID,
          },
          { comment_id: replyId, post_id: ALL_HANDS_LAUNCH_RETRO_POST_ID, deleted_by: "author" },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "lets the circle owner delete a member's reply",
    Effect.fn(
      function* () {
        const replyId = yield* createReply({ ctx: fabiaCtx });

        const exit = yield* deleteReply(replyId, brunoCtx);
        const { comment, removals, deleted } = yield* deletionEffects(replyId);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(comment).toBeNull();
        expect(removals).toHaveLength(1);
        expect(deleted).toMatchObject([{ comment_id: replyId, deleted_by: "circle_admin" }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "lets a circle admin delete a member's subreply",
    Effect.fn(
      function* () {
        const replyId = yield* createReply({ ctx: fabiaCtx });
        const subreplyId = yield* createReply({ ctx: fabiaCtx, repliesToId: replyId });

        const exit = yield* deleteReply(subreplyId, austinCtx);
        const { comment, removals, deleted } = yield* deletionEffects(subreplyId);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(comment).toBeNull();
        expect(removals).toHaveLength(1);
        expect(deleted).toMatchObject([{ comment_id: subreplyId, deleted_by: "circle_admin" }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a plain circle member",
    Effect.fn(
      function* () {
        const replyId = yield* createReply({ ctx: austinCtx });

        const exit = yield* deleteReply(replyId, fabiaCtx);
        const { comment, removals, deleted } = yield* deletionEffects(replyId);

        expect(exit).toStrictEqual(NOT_ALLOWED);
        expect(comment).not.toBeNull();
        expect(removals).toEqual([]);
        expect(deleted).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses an admin of another circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const replyId = yield* createReply({ ctx: fabiaCtx });

        yield* db.teamMember.update({
          where: { id: ALL_HANDS_ADMIN_TEAM_MEMBER_ID },
          data: { role: "member" },
        });

        const exit = yield* deleteReply(replyId, austinCtx);
        const { comment, deleted } = yield* deletionEffects(replyId);

        expect(exit).toStrictEqual(NOT_ALLOWED);
        expect(comment).not.toBeNull();
        expect(deleted).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const seedAgentReply = Effect.gen(function* () {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      authorId: CIRCLE_AGENT_ACTOR_ID,
      triggeredByMemberId: FABIA_MEMBER_ID,
      content: textDocument("The retro is on Thursday."),
    },
  });

  return id;
});

describe("[zero.server] comment.delete agent replies", () => {
  it.effect(
    "records the triggering member deleting the agent's reply",
    Effect.fn(
      function* () {
        const replyId = yield* seedAgentReply;

        const exit = yield* deleteReply(replyId, fabiaCtx);
        const { comment, deleted } = yield* deletionEffects(replyId);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(comment).toBeNull();
        expect(deleted).toMatchObject([{ comment_id: replyId, deleted_by: "triggering_member" }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "records a circle admin deleting the agent's reply as a circle admin",
    Effect.fn(
      function* () {
        const replyId = yield* seedAgentReply;

        const exit = yield* deleteReply(replyId, austinCtx);
        const { comment, deleted } = yield* deletionEffects(replyId);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(comment).toBeNull();
        expect(deleted).toMatchObject([{ comment_id: replyId, deleted_by: "circle_admin" }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] comment.delete story evidence purge", () => {
  it.effect(
    "queues a purge for the reply and the subreply its delete cascades",
    Effect.fn(
      function* () {
        const replyId = yield* createReply({ ctx: fabiaCtx });
        const subreplyId = yield* createReply({ ctx: fabiaCtx, repliesToId: replyId });

        const exit = yield* deleteReply(replyId, fabiaCtx);
        const { comment } = yield* deletionEffects(subreplyId);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(comment).toBeNull();
        expect(yield* purgedEvidence).toStrictEqual(
          evidenceKeys([
            ["chatMessage", replyId],
            ["chatMessage", subreplyId],
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "queues nothing when the delete is refused",
    Effect.fn(
      function* () {
        const replyId = yield* createReply({ ctx: austinCtx });

        const exit = yield* deleteReply(replyId, fabiaCtx);

        expect(exit).toStrictEqual(NOT_ALLOWED);
        expect(yield* purgedEvidence).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "still deletes the reply when the purge can't be scheduled",
    Effect.fn(
      function* () {
        const replyId = yield* createReply({ ctx: fabiaCtx });

        const exit = yield* deleteReply(replyId, fabiaCtx);
        const { comment, removals } = yield* deletionEffects(replyId);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(comment).toBeNull();
        expect(removals).toHaveLength(1);
        expect(yield* purgedEvidence).toStrictEqual([]);
      },
      Effect.provide(
        Layer.mergeAll(
          createServerTestLayer({ seed: true }),
          Layer.fresh(FailingStorySchedulerLive),
        ),
      ),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
