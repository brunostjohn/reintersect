import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest, NotificationsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  type ActivityReasonEntry,
  activitySubjectKey,
  NotificationKeys,
} from "@reintersect/effect/schema";
import { observeRedisPublications } from "@reintersect/effect/test/redis";
import { Effect, Exit } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  migratedActivityFields,
  runMutator,
} from "#__test__/index";
import { STORY_ACCESS_CHANNEL } from "#collab/auth/publish";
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

const APPROVAL: ActivityReasonEntry = {
  reason: "agentApproval",
  tier: "needsYou",
  actorId: null,
  at: Date.parse("2026-10-11T09:00:00Z"),
  sourceKey: "n-agentApproval",
  target: null,
  verb: null,
};

const seedFabiasApprovalRow = Effect.fn("test.seedFabiasApprovalRow")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  const subject = { kind: "agentChat", id: conversationId } as const;

  yield* db.activityItem.create({
    data: {
      memberId: FABIA_MEMBER_ID,
      subjectKey: activitySubjectKey("agentChat", conversationId),
      subjectKind: "agentChat",
      subjectId: conversationId,
      tier: APPROVAL.tier,
      reason: APPROVAL.reason,
      reasonAt: new Date(APPROVAL.at),
      reasons: [APPROVAL],
      sourceKeys: [APPROVAL.sourceKey],
      lastEventAt: new Date(APPROVAL.at),
      ...migratedActivityFields({ subject, reasons: [APPROVAL] }),
    },
  });

  return db.activityItem.findFirstOrThrow({
    where: { memberId: FABIA_MEMBER_ID, subjectId: conversationId },
    select: { unavailableAt: true, hasOpenRequest: true },
  });
});

describe("[zero.server] ai share mutators", () => {
  it.effect(
    "takes the chat away from the circle's members once its circle share is removed",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation();

        yield* runMutator(aiShareServerMutators.addCircleShare, {
          args: { id: createId(), conversationId, teamId: ALL_HANDS_TEAM_ID },
          ctx: brunoContext,
        });

        const fabiasRow = yield* seedFabiasApprovalRow(conversationId);
        const shared = yield* fabiasRow;

        yield* runMutator(aiShareServerMutators.removeCircleShare, {
          args: { conversationId, teamId: ALL_HANDS_TEAM_ID },
          ctx: brunoContext,
        });

        expect(shared).toStrictEqual({ unavailableAt: null, hasOpenRequest: true });
        expect(yield* fabiasRow).toStrictEqual({
          unavailableAt: expect.any(Date),
          hasOpenRequest: false,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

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
    "puts the grantee in the sidebar once, marked as arriving through a share",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = yield* seedConversation();

        yield* runMutator(aiShareServerMutators.addMemberShare, {
          args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
          ctx: brunoContext,
        });

        const first = yield* db.memberAgentConversationParticipant.findFirstOrThrow({
          where: { conversationId, memberId: FABIA_MEMBER_ID },
        });

        expect(first.sharedAt).not.toBeNull();
        expect(first.lastParticipatedAt.getTime()).toStrictEqual(first.sharedAt?.getTime());

        yield* runMutator(aiShareServerMutators.addMemberShare, {
          args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
          ctx: brunoContext,
        });

        const participants = yield* db.memberAgentConversationParticipant.findMany({
          where: { conversationId },
        });

        expect(participants).toHaveLength(1);
        expect(participants[0]?.lastParticipatedAt.getTime()).toStrictEqual(
          first.lastParticipatedAt.getTime(),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps the row of a member who took part before the share arrived",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = yield* seedConversation();
        const lastParticipatedAt = new Date("2026-01-01T00:00:00.000Z");

        yield* db.memberAgentConversationParticipant.create({
          data: {
            id: createId(),
            conversationId,
            memberId: FABIA_MEMBER_ID,
            lastParticipatedAt,
          },
        });

        const result = yield* runMutator(aiShareServerMutators.addMemberShare, {
          args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const participants = yield* db.memberAgentConversationParticipant.findMany({
          where: { conversationId },
        });

        expect(participants).toHaveLength(1);
        expect(participants[0]?.sharedAt).toBeNull();
        expect(participants[0]?.lastParticipatedAt).toStrictEqual(lastParticipatedAt);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves a circle share out of the sidebar",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = yield* seedConversation();

        yield* runMutator(aiShareServerMutators.addCircleShare, {
          args: { id: createId(), conversationId, teamId: FRENS_TEAM_ID },
          ctx: brunoContext,
        });

        expect(
          yield* db.memberAgentConversationParticipant.findMany({ where: { conversationId } }),
        ).toStrictEqual([]);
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

        yield* db.memberAgentConversationState.create({
          data: { id: conversationId, ongoingStreamId: createId() },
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

  it.effect(
    "publishes a story access change for every share change once it commits",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation();

        const { publications } = yield* observeRedisPublications({
          operation: Effect.gen(function* () {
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
          }),
        });

        expect(
          publications
            .filter(({ channel }) => channel === STORY_ACCESS_CHANNEL)
            .map(({ message }) => JSON.parse(message)),
        ).toStrictEqual(
          Array.from({ length: 6 }, () => ({
            _tag: "agentChat",
            agentConversationId: conversationId,
          })),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
