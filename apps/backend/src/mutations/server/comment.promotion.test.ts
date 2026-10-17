import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  REINTERSECT_ORG_ID,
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
  validParagraphContent,
} from "#__test__/index";
import { commentServerMutators } from "#mutations/server/comment";

const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const reply = (postId: string, createdAt: number) =>
  runMutator(commentServerMutators.create, {
    args: {
      id: createId(),
      postId,
      content: validParagraphContent,
      createdAt,
      eventId: createUlid(createdAt),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
    },
    ctx: fabiaCtx,
  });

describe("[zero.server] comment.create promotion", () => {
  it.effect(
    "captures the reply promotion and schedules post sync only for the first reply",
    Effect.fn(
      function* () {
        const jobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: new Date(Date.now() - 60_000),
        });
        const firstAt = Date.now();

        yield* reply(postId, firstAt);
        yield* reply(postId, firstAt + 1000);

        const syncs = (yield* jobs.getScheduledJobs).filter(
          (job) => job.jobId === "sync-post-to-meilisearch" && job.payload.postId === postId,
        );
        const promoted = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "app_conversation_promoted",
        );

        expect(syncs).toHaveLength(1);
        expect(promoted.map(({ properties }) => properties)).toMatchObject([
          {
            stream_id: streamId,
            conversation_id: postId,
            via: "reply",
            minutes_since_created: 1,
            circle_id: ALL_HANDS_TEAM_ID,
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
