import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { transcriptItemId, transcriptRows } from "@reintersect/database/agentTranscript";
import {
  toPrismaSegmentCreate,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { createUlid } from "@reintersect/database/ulid";
import {
  type ActivityReasonEntry,
  activitySubjectKey,
  NotificationKeys,
} from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, Effect } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  migratedActivityFields,
  runMutator,
} from "#__test__/index";
import { aiClientToolServerMutators } from "./clientTools.ts";

const seedPendingConnection = Effect.gen(function* () {
  const db = yield* PrismaService;

  const conversationId = createId();
  const messageId = createId();
  const eventId = createUlid(Date.now());
  const message = {
    id: messageId,
    parts: [
      {
        type: "tool-createConnection",
        toolCallId: "call-1",
        state: "input-available",
        input: { toolkitSlug: "gmail", purpose: "read inbox" },
      },
    ] as unknown[] as TranscriptPart[],
  };
  const rows = transcriptRows({
    conversationId,
    parentEvent: { id: eventId, sortPath: eventId },
    message,
    settled: true,
  });

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Pending tool",
      conversationType: "codex",
    },
  });
  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: messageId,
      conversationId,
      ...transcriptMessageData({ message, rows, seededAt: new Date() }),
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: eventId, conversationId, sortPath: eventId, assistantMessageId: messageId },
  });
  yield* db.memberAgentConversationAssistantSegment.createMany({
    data: rows.segments.map(toPrismaSegmentCreate),
  });
  yield* db.memberAgentConversationEvent.createMany({ data: rows.events });
  yield* db.memberAgentConversationAssistantItem.createMany({ data: rows.items });
  yield* db.memberAgentConversationAssistantItemDetail.createMany({ data: rows.details });

  return { conversationId, messageId };
});

const rejectOptions = (conversationId: string, messageId: string) => ({
  args: {
    conversationId,
    messageId,
    toolCallId: "call-1",
    toolName: "createConnection" as const,
  },
  ctx: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
});

it.effect(
  "cleans notifications on repeated rejection without duplicating the resolution event",
  Effect.fn(
    function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;
      const posthog = yield* PosthogTest;

      const { conversationId, messageId } = yield* seedPendingConnection;
      const options = rejectOptions(conversationId, messageId);

      yield* runMutator(aiClientToolServerMutators.rejectClientTool, options);
      yield* runMutator(aiClientToolServerMutators.rejectClientTool, options);

      const scheduled = yield* jobs.getScheduledJobs;
      const captured = yield* posthog.getCapturedEvents;

      expect(scheduled.filter(({ jobId }) => jobId === "remove-notifications")).toEqual([
        expect.objectContaining({
          payload: { deleteKey: NotificationKeys.agentConversation(conversationId) },
        }),
        expect.objectContaining({
          payload: { deleteKey: NotificationKeys.agentConversation(conversationId) },
        }),
      ]);
      expect(captured.filter(({ event }) => event === "agent_client_tool_resolved")).toEqual([
        expect.objectContaining({
          properties: expect.objectContaining({ resolution: "rejected", agent_kind: "codex" }),
        }),
      ]);

      const detail = yield* db.memberAgentConversationAssistantItemDetail.findUniqueOrThrow({
        where: { itemId: transcriptItemId(messageId, 0) },
      });

      expect(detail.part).toMatchObject({
        state: "output-available",
        output: { toolkitSlug: "gmail", outcome: "cancelled" },
      });
    },
    Effect.provide(createServerTestLayer({ seed: true })),
    Effect.withConfigProvider(MockConfigProvider),
  ),
);

const AT = new Date("2026-10-11T09:00:00Z");

const reasonEntry = (
  reason: ActivityReasonEntry["reason"],
  tier: ActivityReasonEntry["tier"],
): ActivityReasonEntry => ({
  reason,
  tier,
  actorId: null,
  at: AT.getTime(),
  sourceKey: `n-${reason}`,
  target: null,
  verb: null,
});

interface ChatItemOptions {
  readonly conversationId: string;
  readonly memberId: string;
}

interface SeedChatItemOptions extends ChatItemOptions {
  readonly reasons: Array.NonEmptyReadonlyArray<ActivityReasonEntry>;
}

const seedChatItem = Effect.fn("test.seedChatItem")(function* ({
  conversationId,
  memberId,
  reasons,
}: SeedChatItemOptions) {
  const db = yield* PrismaService;

  const lead = Array.lastNonEmpty(reasons);

  yield* db.activityItem.create({
    data: {
      memberId,
      subjectKey: activitySubjectKey("agentChat", conversationId),
      subjectKind: "agentChat",
      subjectId: conversationId,
      tier: lead.tier,
      reason: lead.reason,
      reasonAt: AT,
      reasons: [...reasons],
      sourceKeys: Array.map(reasons, ({ sourceKey }) => sourceKey),
      lastEventAt: AT,
      ...migratedActivityFields({ subject: { kind: "agentChat", id: conversationId }, reasons }),
    },
  });
});

const chatItem = ({ conversationId, memberId }: ChatItemOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUniqueOrThrow({
      where: {
        memberId_subjectKey: {
          memberId,
          subjectKey: activitySubjectKey("agentChat", conversationId),
        },
      },
      select: { state: true, tier: true, reason: true, sourceKeys: true },
    }),
  );

it.effect(
  "settles the agent's question for every member and keeps their own reasons",
  Effect.fn(
    function* () {
      const { conversationId, messageId } = yield* seedPendingConnection;

      yield* seedChatItem({
        conversationId,
        memberId: BRUNO_MEMBER_ID,
        reasons: [reasonEntry("agentApproval", "needsYou")],
      });
      yield* seedChatItem({
        conversationId,
        memberId: FABIA_MEMBER_ID,
        reasons: [
          reasonEntry("agentShared", "worthKnowing"),
          reasonEntry("agentNeedsInput", "needsYou"),
        ],
      });
      yield* seedChatItem({
        conversationId,
        memberId: AUSTIN_MEMBER_ID,
        reasons: [reasonEntry("agentFailed", "needsYou"), reasonEntry("agentQuestion", "needsYou")],
      });

      yield* runMutator(
        aiClientToolServerMutators.rejectClientTool,
        rejectOptions(conversationId, messageId),
      );

      expect(yield* chatItem({ conversationId, memberId: BRUNO_MEMBER_ID })).toMatchObject({
        state: "seen",
        tier: "worthKnowing",
      });
      expect(yield* chatItem({ conversationId, memberId: FABIA_MEMBER_ID })).toStrictEqual({
        state: "new",
        tier: "worthKnowing",
        reason: "agentShared",
        sourceKeys: ["n-agentShared", "n-agentNeedsInput"],
      });
      expect(yield* chatItem({ conversationId, memberId: AUSTIN_MEMBER_ID })).toStrictEqual({
        state: "new",
        tier: "needsYou",
        reason: "agentFailed",
        sourceKeys: ["n-agentFailed", "n-agentQuestion"],
      });
    },
    Effect.provide(createServerTestLayer({ seed: true })),
    Effect.withConfigProvider(MockConfigProvider),
  ),
);
