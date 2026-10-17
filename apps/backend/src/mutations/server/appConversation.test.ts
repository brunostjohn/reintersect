import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  seedAppConversation,
  seedAppStream,
} from "#__test__/index";
import { appConversationServerMutators } from "#mutations/server/appConversation";

const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const engagementEffects = (postId: string) =>
  Effect.gen(function* () {
    const jobs = yield* BackgroundJobsTest;
    const posthog = yield* PosthogTest;

    const scheduled = yield* jobs.getScheduledJobs;
    const events = yield* posthog.getCapturedEvents;

    return {
      extractions: scheduled.filter(
        (job) => job.jobId === "extract-post-memories" && job.payload.postId === postId,
      ),
      engaged: events.filter(({ event }) => event === "app_conversation_engaged"),
    };
  });

const seedConversation = Effect.fn("test.seedEngagedConversation")(function* () {
  const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
  const postId = yield* seedAppConversation({
    teamId: ALL_HANDS_TEAM_ID,
    appStreamId: streamId,
    lastAppActivityAt: new Date(Date.now() - 60_000),
  });

  return { streamId, postId };
});

describe("[zero.server] appConversation.engage", () => {
  it.effect(
    "schedules memory extraction and captures analytics only on the first engagement",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { streamId, postId } = yield* seedConversation();

        yield* runMutator(appConversationServerMutators.engage, {
          args: { postId, signal: "dwell" },
          ctx: fabiaCtx,
        });
        yield* runMutator(appConversationServerMutators.engage, {
          args: { postId, signal: "copy_link" },
          ctx: fabiaCtx,
        });

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const { extractions, engaged } = yield* engagementEffects(postId);

        expect(post.engagedAt).toBeInstanceOf(Date);
        expect(post.promotedAt).toBeNull();
        expect(extractions).toHaveLength(1);
        expect(engaged).toMatchObject([
          { properties: { stream_id: streamId, conversation_id: postId, signal: "dwell" } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves a promoted conversation alone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { postId } = yield* seedConversation();

        yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: { promotedAt: new Date(), promotedByMemberId: FABIA_MEMBER_ID },
        });
        yield* runMutator(appConversationServerMutators.engage, {
          args: { postId, signal: "copy_link" },
          ctx: fabiaCtx,
        });

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const { extractions, engaged } = yield* engagementEffects(postId);

        expect(post.engagedAt).toBeNull();
        expect({ extractions, engaged }).toStrictEqual({ extractions: [], engaged: [] });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
