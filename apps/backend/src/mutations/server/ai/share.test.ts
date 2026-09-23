import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest, NotificationsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { aiShareServerMutators } from "#mutations/server/ai/share";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const fabiaContext = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const seedConversation = Effect.fn("test.seedConversation")(function* () {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "New Chat",
    },
  });

  return id;
});

describe("[zero.server] ai share mutators", () => {
  it.effect(
    "defers the shared notification for direct member grants",
    Effect.fn(
      function* () {
        const backgroundJobs = yield* BackgroundJobsTest;
        const notifications = yield* NotificationsTest;

        const conversationId = yield* seedConversation();
        const grantId = createId();

        const result = yield* runMutator(aiShareServerMutators.addMemberShare, {
          args: { id: grantId, conversationId, memberId: FABIA_MEMBER_ID },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* notifications.getScheduledNotifications).toContainEqual(
          expect.objectContaining({
            id: "agent-conversation-shared",
            payload: { conversationId, memberId: FABIA_MEMBER_ID },
            actorId: BRUNO_MEMBER_ID,
            idempotencyKey: grantId,
          }),
        );
        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "revoke-personal-command-environments",
            payload: { conversationId },
            idempotencyKey: `member-share-${grantId}`,
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps circle shares silent",
    Effect.fn(
      function* () {
        const backgroundJobs = yield* BackgroundJobsTest;
        const notifications = yield* NotificationsTest;

        const conversationId = yield* seedConversation();
        const grantId = createId();

        const result = yield* runMutator(aiShareServerMutators.addCircleShare, {
          args: { id: grantId, conversationId, teamId: FRENS_TEAM_ID },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* notifications.getScheduledNotifications).toStrictEqual([]);
        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "revoke-personal-command-environments",
            payload: { conversationId },
            idempotencyKey: `circle-share-${grantId}`,
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "allows sharing while a conversation generation is active",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation();

        yield* db.memberAgentConversation.update({
          where: { id: conversationId },
          data: { ongoingStreamId: createId() },
        });

        const result = yield* runMutator(aiShareServerMutators.addMemberShare, {
          args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "schedules grantee-scoped notification cleanup on revocation and leave",
    Effect.fn(
      function* () {
        const backgroundJobs = yield* BackgroundJobsTest;
        const conversationId = yield* seedConversation();

        yield* runMutator(aiShareServerMutators.addMemberShare, {
          args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
          ctx: brunoContext,
        });
        yield* runMutator(aiShareServerMutators.removeMemberShare, {
          args: { conversationId, memberId: FABIA_MEMBER_ID },
          ctx: brunoContext,
        });
        yield* runMutator(aiShareServerMutators.addMemberShare, {
          args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
          ctx: brunoContext,
        });
        yield* runMutator(aiShareServerMutators.leaveSharedConversation, {
          args: { conversationId },
          ctx: fabiaContext,
        });

        const jobs = yield* backgroundJobs.getScheduledJobs;
        const cleanupJobs = jobs.filter(({ jobId }) => jobId === "remove-notifications");

        expect(cleanupJobs).toHaveLength(2);

        for (const job of cleanupJobs) {
          expect(job.payload).toStrictEqual({
            deleteKey: NotificationKeys.agentConversationShare(conversationId, FABIA_MEMBER_ID),
          });
        }
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "schedules a conversation asset search sync for every share change",
    Effect.fn(
      function* () {
        const backgroundJobs = yield* BackgroundJobsTest;
        const conversationId = yield* seedConversation();

        yield* runMutator(aiShareServerMutators.addMemberShare, {
          args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
          ctx: brunoContext,
        });
        yield* runMutator(aiShareServerMutators.removeMemberShare, {
          args: { conversationId, memberId: FABIA_MEMBER_ID },
          ctx: brunoContext,
        });
        yield* runMutator(aiShareServerMutators.addCircleShare, {
          args: { id: createId(), conversationId, teamId: FRENS_TEAM_ID },
          ctx: brunoContext,
        });
        yield* runMutator(aiShareServerMutators.removeCircleShare, {
          args: { conversationId, teamId: FRENS_TEAM_ID },
          ctx: brunoContext,
        });
        yield* runMutator(aiShareServerMutators.addMemberShare, {
          args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
          ctx: brunoContext,
        });
        yield* runMutator(aiShareServerMutators.leaveSharedConversation, {
          args: { conversationId },
          ctx: fabiaContext,
        });

        const jobs = yield* backgroundJobs.getScheduledJobs;
        const assetSyncJobs = jobs.filter(
          ({ jobId }) => jobId === "sync-conversation-assets-to-meilisearch",
        );

        expect(assetSyncJobs).toHaveLength(6);

        for (const job of assetSyncJobs) {
          expect(job).toStrictEqual(
            expect.objectContaining({
              payload: { conversationId },
              options: expect.objectContaining({
                deduplication: expect.objectContaining({
                  id: `conversation-assets:${conversationId}`,
                }),
              }),
            }),
          );
        }
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
