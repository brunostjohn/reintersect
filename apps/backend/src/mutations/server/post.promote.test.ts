import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest, NotificationsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  seedAppConversation,
  seedAppStream,
} from "#__test__/index";
import { postPromotionServerMutators } from "#mutations/server/appConversation";

const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };
const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const THIRTY_MINUTES = 30 * 60_000;

const promotionEffects = (postId: string) =>
  Effect.gen(function* () {
    const jobs = yield* BackgroundJobsTest;
    const notifications = yield* NotificationsTest;
    const posthog = yield* PosthogTest;

    const scheduled = yield* jobs.getScheduledJobs;
    const notified = yield* notifications.getScheduledNotifications;
    const events = yield* posthog.getCapturedEvents;

    return {
      syncs: scheduled.filter(
        (job) => job.jobId === "sync-post-to-meilisearch" && job.payload.postId === postId,
      ),
      extractions: scheduled.filter(
        (job) => job.jobId === "extract-post-memories" && job.payload.postId === postId,
      ),
      promoted: events.filter(({ event }) => event === "app_conversation_promoted"),
      circleNotifications: notified.filter(({ id }) => id === "new-circle-post"),
    };
  });

const promote = (postId: string, ctx: typeof fabiaCtx) => {
  const createdAt = Date.now();

  return runMutator(postPromotionServerMutators.promote, {
    args: { postId, eventId: createUlid(createdAt), createdAt, subscriberId: createId() },
    ctx,
  });
};

describe("[zero.server] post.promote", () => {
  it.effect(
    "defers search sync, memory extraction, the circle notification and analytics only on the promoting call",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: new Date(Date.now() - THIRTY_MINUTES),
        });

        yield* promote(postId, fabiaCtx);
        yield* promote(postId, fabiaCtx);

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const { syncs, extractions, promoted, circleNotifications } =
          yield* promotionEffects(postId);

        expect(post.promotedByMemberId).toBe(FABIA_MEMBER_ID);
        expect(syncs).toHaveLength(1);
        expect(extractions).toHaveLength(1);
        expect(circleNotifications).toEqual([
          expect.objectContaining({
            payload: { excludedMemberIds: [], postId, reason: "promoted" },
            actorId: FABIA_MEMBER_ID,
            idempotencyKey: `promoted-${postId}`,
          }),
        ]);
        expect(promoted.map(({ properties }) => properties)).toMatchObject([
          {
            stream_id: streamId,
            conversation_id: postId,
            via: "discuss",
            circle_id: ALL_HANDS_TEAM_ID,
          },
        ]);
        expect(promoted[0]?.properties?.minutes_since_created).toBeGreaterThanOrEqual(30);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "does nothing for a member conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(0);

        yield* promote(postId, brunoCtx);

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const { syncs, extractions, promoted, circleNotifications } =
          yield* promotionEffects(postId);

        expect(post.promotedAt).toBeNull();
        expect(syncs).toEqual([]);
        expect(circleNotifications).toEqual([]);
        expect(extractions).toEqual([]);
        expect(promoted).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
