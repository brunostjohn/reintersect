import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_POST_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { RedisClientService } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { SYSTEM_METADATA_OPEN_TAG } from "@reintersect/effect/utils";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Exit } from "effect";
import {
  createServerTestLayer,
  expectParseError,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { aiServerMutators } from "#mutations/server/ai/index";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const executeArgs = (postId: string = DECISION_DEMO_POST_ID) => {
  const now = Date.now();

  return {
    postId,
    conversationId: createId(),
    participantId: createId(),
    shareId: createId(),
    systemEventId: createId(),
    eventId: createUlid(now),
    assistantMessageId: createId(),
    assistantEventId: createUlid(now + 1),
    streamId: createId(),
    startedAt: now + 2500,
    modelProvider: "OpenAICodex" as const,
    modelId: "gpt-5.5",
    posthogSessionId: "posthog-session-1",
  };
};

describe("[zero.server] ai.executePost", () => {
  it.effect(
    "creates the shared conversation, locks the mutex, and schedules a message-less run",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const args = { ...executeArgs(), note: paragraph("Start with Linear.") };

        const result = yield* runMutator(aiServerMutators.executePost, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: args.conversationId },
          include: { sharedWithCircles: true, systemEvents: true },
        });

        expect(conversation).toMatchObject({
          memberId: BRUNO_MEMBER_ID,
          purpose: "execute",
          initiatedFromPostId: DECISION_DEMO_POST_ID,
          ongoingStreamId: null,
          eventCount: 2,
          messageCount: 1,
        });
        expect(conversation.generationRequestedAt).not.toBeNull();
        expect(conversation.sharedWithCircles.map(({ teamId }) => teamId)).toStrictEqual([
          ALL_HANDS_TEAM_ID,
        ]);
        expect(conversation.systemEvents[0]?.data).toStrictEqual({
          kind: "execute",
          postId: DECISION_DEMO_POST_ID,
          note: args.note,
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const generationJobs = jobs.filter((job) => job.jobId === "run-generation");

        expect(generationJobs).toHaveLength(1);
        expect(generationJobs[0]?.idempotencyKey).toBe(args.streamId);
        expect(generationJobs[0]?.payload).toMatchObject({
          chatId: args.conversationId,
          streamId: args.streamId,
          assistantMessageId: args.assistantMessageId,
          assistantEventId: args.assistantEventId,
          memberId: BRUNO_MEMBER_ID,
          posthogSessionId: args.posthogSessionId,
        });
        expect(generationJobs[0]?.payload).not.toHaveProperty("newUiMessage");
        expect(generationJobs[0]?.payload).not.toHaveProperty("eventId");

        const { unlockId } = (generationJobs[0]?.payload ?? {}) as { unlockId: string };

        expect(unlockId).toBeTruthy();
        expect(yield* redis.synchronizedMutex(args.conversationId).isLocked).toBe(true);

        yield* redis.synchronizedMutex(args.conversationId, { unlockId }).unlock;
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a note carrying the system metadata sentinel",
    Effect.fn(
      function* () {
        const result = yield* runMutator(aiServerMutators.executePost, {
          args: { ...executeArgs(), note: paragraph(SYSTEM_METADATA_OPEN_TAG) },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expectParseError(result, "Content contains a reserved system character");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "counts the readable, undismissed ledger on the started event",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const connectorResource = (externalRef: string) => ({
          organizationId: REINTERSECT_ORG_ID,
          provider: "Linear" as const,
          externalRef,
          url: `https://linear.app/reintersect/issue/${externalRef}`,
          title: externalRef,
          description: "Onboarding drops members on step three.",
          details: {},
        });

        yield* db.connectorResource.createMany({
          data: [connectorResource("linear:issue:REI-1"), connectorResource("linear:issue:REI-2")],
        });
        yield* db.postResource.createMany({
          data: [
            {
              organizationId: REINTERSECT_ORG_ID,
              postId: DECISION_DEMO_POST_ID,
              provider: "Linear",
              externalRef: "linear:issue:REI-1",
              boundBy: "post",
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              postId: DECISION_DEMO_POST_ID,
              provider: "Linear",
              externalRef: "linear:issue:REI-2",
              boundBy: "dismissed",
              dismissedAt: new Date(),
            },
          ],
        });
        yield* db.postLink.createMany({
          data: [
            {
              organizationId: REINTERSECT_ORG_ID,
              fromPostId: DECISION_DEMO_POST_ID,
              toPostId: ALL_HANDS_DISCUSSION_POST_ID,
              kind: "mention",
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              fromPostId: DECISION_DEMO_POST_ID,
              toPostId: ALL_HANDS_DISCUSSION_POST_ID,
              kind: "similar",
              score: 0.9,
            },
          ],
        });

        const args = executeArgs();

        yield* runMutator(aiServerMutators.executePost, { args, ctx: brunoContext });

        const captures = yield* posthog.getCapturedEvents;
        const started = captures.find(({ event }) => event === "agent_execute_started");

        expect(started?.properties).toMatchObject({
          conversation_id: args.conversationId,
          post_id: DECISION_DEMO_POST_ID,
          target_circle_id: ALL_HANDS_TEAM_ID,
          resource_count: 1,
          linked_post_count: 1,
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const { unlockId } = (jobs.find(({ jobId }) => jobId === "run-generation")?.payload ??
          {}) as { unlockId: string };

        yield* redis.synchronizedMutex(args.conversationId, { unlockId }).unlock;
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a conversation id owned by another member without writing anything",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const args = executeArgs();

        yield* db.memberAgentConversation.create({
          data: {
            id: args.conversationId,
            memberId: FABIA_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "New Chat",
          },
        });

        const result = yield* runMutator(aiServerMutators.executePost, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "This conversation belongs to another member." }),
          ),
        );

        const shares = yield* db.sharedCircleToMemberAgentConversation.findMany({
          where: { conversationId: args.conversationId },
        });
        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId: args.conversationId },
        });

        expect(shares).toHaveLength(0);
        expect(events).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
