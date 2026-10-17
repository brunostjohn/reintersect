import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_TYPOGRAPHY_POST_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Exit } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  seedAppConversation,
  seedAppStream,
} from "#__test__/index";
import { postServerMutators } from "#mutations/server/post";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };
const austinCtx = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };

const NOT_ALLOWED = Exit.fail(
  new NotAllowedException({ message: "Only the author or a circle admin can delete this post" }),
);

const deletePost = (postId: string, ctx: typeof brunoCtx) =>
  runMutator(postServerMutators.delete, { args: { postId, teamSlug: "all-hands" }, ctx }).pipe(
    Effect.exit,
  );

const deletionEffects = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const jobs = yield* BackgroundJobsTest;
    const posthog = yield* PosthogTest;

    const post = yield* db.teamMessageBoardPost.findUnique({ where: { id: postId } });
    const scheduled = yield* jobs.getScheduledJobs;
    const events = yield* posthog.getCapturedEvents;

    return {
      post,
      syncs: scheduled.filter(
        (job) => job.jobId === "sync-post-to-meilisearch" && job.payload.postId === postId,
      ),
      deleted: events
        .filter(({ event }) => event === "message_board_post_deleted")
        .map(({ properties }) => properties),
    };
  });

describe("[zero.server] post.delete moderation", () => {
  it.effect(
    "revalidates the public recaps of the conversation's ended calls",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        yield* db.call.create({
          data: {
            id: "deleted-post-call",
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            createdById: FABIA_MEMBER_ID,
            status: "ended",
            shareToken: "deleted-post-call-share",
            roomName: "call_deleted-post-call",
          },
        });

        const exit = yield* deletePost(ALL_HANDS_LAUNCH_RETRO_POST_ID, fabiaCtx);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(
          (yield* jobs.getScheduledJobs).filter(
            ({ jobId }) => jobId === "revalidate-public-recaps",
          ),
        ).toEqual([expect.objectContaining({ payload: { callIds: ["deleted-post-call"] } })]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "lets the author delete their own conversation",
    Effect.fn(
      function* () {
        const exit = yield* deletePost(ALL_HANDS_LAUNCH_RETRO_POST_ID, fabiaCtx);
        const { post, syncs, deleted } = yield* deletionEffects(ALL_HANDS_LAUNCH_RETRO_POST_ID);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(post).toBeNull();
        expect(syncs).toHaveLength(1);
        expect(deleted).toMatchObject([
          { post_id: ALL_HANDS_LAUNCH_RETRO_POST_ID, deleted_by: "author" },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "lets the circle owner delete a member's conversation",
    Effect.fn(
      function* () {
        const exit = yield* deletePost(ALL_HANDS_LAUNCH_RETRO_POST_ID, brunoCtx);
        const { post, syncs, deleted } = yield* deletionEffects(ALL_HANDS_LAUNCH_RETRO_POST_ID);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(post).toBeNull();
        expect(syncs).toHaveLength(1);
        expect(deleted).toMatchObject([
          {
            post_id: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            deleted_by: "circle_admin",
            circle_id: ALL_HANDS_TEAM_ID,
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "lets a circle admin delete a member's conversation",
    Effect.fn(
      function* () {
        const exit = yield* deletePost(ALL_HANDS_LAUNCH_RETRO_POST_ID, austinCtx);
        const { post, deleted } = yield* deletionEffects(ALL_HANDS_LAUNCH_RETRO_POST_ID);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(post).toBeNull();
        expect(deleted).toMatchObject([
          { post_id: ALL_HANDS_LAUNCH_RETRO_POST_ID, deleted_by: "circle_admin" },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "lets a circle admin delete an app conversation",
    Effect.fn(
      function* () {
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: new Date(),
        });

        const exit = yield* deletePost(postId, austinCtx);
        const { post, syncs, deleted } = yield* deletionEffects(postId);

        expect(Exit.isSuccess(exit)).toBe(true);
        expect(post).toBeNull();
        expect(syncs).toHaveLength(1);
        expect(deleted).toMatchObject([{ post_id: postId, deleted_by: "circle_admin" }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a plain circle member",
    Effect.fn(
      function* () {
        const exit = yield* deletePost(AUSTIN_TYPOGRAPHY_POST_ID, fabiaCtx);
        const { post, syncs, deleted } = yield* deletionEffects(AUSTIN_TYPOGRAPHY_POST_ID);

        expect(exit).toStrictEqual(NOT_ALLOWED);
        expect(post).not.toBeNull();
        expect(syncs).toEqual([]);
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

        yield* db.teamMember.update({
          where: { id: ALL_HANDS_ADMIN_TEAM_MEMBER_ID },
          data: { role: "member" },
        });

        const exit = yield* deletePost(ALL_HANDS_LAUNCH_RETRO_POST_ID, austinCtx);
        const { post, deleted } = yield* deletionEffects(ALL_HANDS_LAUNCH_RETRO_POST_ID);

        expect(exit).toStrictEqual(NOT_ALLOWED);
        expect(post).not.toBeNull();
        expect(deleted).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
