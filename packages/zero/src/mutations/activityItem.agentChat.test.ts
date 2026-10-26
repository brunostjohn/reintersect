import type { TranscriptPendingClientTool } from "@reintersect/database/agentTranscript";
import type { ActivityReasonEntry } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import {
  foldAssistantTranscript,
  summarizeTranscript,
} from "@reintersect/database/agentTranscript";
import { createUlid } from "@reintersect/database/ulid";
import {
  ActivityOpenRequestsSchema,
  activitySubjectKey,
  NotificationKeys,
} from "@reintersect/effect/schema";
import { Array, Effect, Schema } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  migratedActivityFields,
  runMutator,
  seedConversation,
  validParagraphContent,
} from "#__test__/index";
import {
  aiClientMutators,
  notificationsClientMutators,
  reviewCommentClientMutators,
} from "#mutations/index";

const AT = new Date("2026-10-11T09:00:00Z").getTime();

const SHARED: ActivityReasonEntry = {
  reason: "agentShared",
  tier: "worthKnowing",
  actorId: FABIA_MEMBER_ID,
  at: AT,
  sourceKey: "n-shared",
  target: null,
  verb: "openChat",
};

const ANSWERED: ActivityReasonEntry = {
  reason: "agentAnswered",
  tier: "needsYou",
  actorId: null,
  at: AT + 1000,
  sourceKey: "n-answered",
  target: null,
  verb: "reply",
};

const NEEDS_INPUT: ActivityReasonEntry = {
  reason: "agentNeedsInput",
  tier: "needsYou",
  actorId: FABIA_MEMBER_ID,
  at: AT + 2000,
  sourceKey: "n-needs-input",
  target: null,
  verb: "answer",
};

const QUESTION: ActivityReasonEntry = {
  reason: "agentQuestion",
  tier: "needsYou",
  actorId: null,
  at: AT + 3000,
  sourceKey: "n-question",
  target: null,
  verb: "answer",
};

const APPROVAL: ActivityReasonEntry = {
  reason: "agentApproval",
  tier: "needsYou",
  actorId: null,
  at: AT + 4000,
  sourceKey: "n-approval",
  target: "call-1",
  verb: "approve",
};

const FAILED: ActivityReasonEntry = {
  reason: "agentFailed",
  tier: "needsYou",
  actorId: null,
  at: AT + 5000,
  sourceKey: "n-failed",
  target: null,
  verb: "retry",
};

const CHANGES: ActivityReasonEntry = {
  reason: "agentChanges",
  tier: "needsYou",
  actorId: null,
  at: AT + 6000,
  sourceKey: "n-changes",
  target: null,
  verb: "review",
};

const STARTED: ActivityReasonEntry = {
  reason: "agentStarted",
  tier: "worthKnowing",
  actorId: FABIA_MEMBER_ID,
  at: AT + 500,
  sourceKey: "n-started",
  target: null,
  verb: "openChat",
};

const FINISHED: ActivityReasonEntry = {
  reason: "agentDone",
  tier: "worthKnowing",
  actorId: null,
  at: AT + 7000,
  sourceKey: "n-finished",
  target: null,
  verb: "openChat",
};

interface ChatItemOptions {
  readonly conversationId: string;
  readonly memberId?: string;
}

interface SeedChatItemOptions extends ChatItemOptions {
  readonly reasons: Array.NonEmptyReadonlyArray<ActivityReasonEntry>;
}

const seedChatItem = Effect.fn("test.seedChatItem")(function* ({
  conversationId,
  memberId = BRUNO_MEMBER_ID,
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
      reasonActorId: lead.actorId,
      reasonAt: new Date(lead.at),
      reasons: [...reasons],
      sourceKeys: Array.map(reasons, ({ sourceKey }) => sourceKey),
      primaryVerb: lead.verb,
      lastEventAt: new Date(lead.at),
      ...migratedActivityFields({ subject: { kind: "agentChat", id: conversationId }, reasons }),
    },
  });
});

const chatItem = ({ conversationId, memberId = BRUNO_MEMBER_ID }: ChatItemOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUniqueOrThrow({
      where: {
        memberId_subjectKey: {
          memberId,
          subjectKey: activitySubjectKey("agentChat", conversationId),
        },
      },
      select: { state: true, tier: true, reason: true, openRequests: true },
    }),
  ).pipe(
    Effect.map(({ openRequests, ...item }) => ({
      ...item,
      open: Array.map(
        Schema.decodeUnknownSync(ActivityOpenRequestsSchema)(openRequests),
        ({ reason }) => reason,
      ),
    })),
  );

const openChat = (conversationId: string) =>
  runMutator(notificationsClientMutators.markReadByReadKey, {
    args: { readKey: NotificationKeys.agentConversation(conversationId) },
    ctx: brunoContext,
  });

const brunoChat = seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(0) });

const seedLatestReply = Effect.fn("test.seedLatestReply")(function* (
  pendingToolTypes: ReadonlyArray<TranscriptPendingClientTool["type"]>,
) {
  const db = yield* PrismaService;

  const conversationId = yield* brunoChat;
  const assistantMessageId = createId();
  const eventId = createUlid(Date.now());

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: assistantMessageId,
      conversationId,
      message: { id: assistantMessageId, role: "assistant", parts: [] },
      transcriptSummary: {
        ...summarizeTranscript({ fold: foldAssistantTranscript([]) }),
        pendingClientTools: Array.map(pendingToolTypes, (type) => ({
          toolCallId: "call-1",
          type,
          input: {},
        })),
      },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: eventId, conversationId, sortPath: eventId, assistantMessageId },
  });

  return { conversationId, assistantMessageId };
});

describe("[zero.client] opening an agent chat", () => {
  it.effect(
    "reads the chat the person opens and keeps each request until its own action settles it",
    Effect.fn(
      function* () {
        const opened = createId();
        const elsewhere = createId();

        yield* seedChatItem({
          conversationId: opened,
          reasons: [SHARED, STARTED, ANSWERED, FAILED, CHANGES, FINISHED],
        });
        yield* seedChatItem({ conversationId: elsewhere, reasons: [SHARED] });

        yield* openChat(opened);

        expect(yield* chatItem({ conversationId: opened })).toStrictEqual({
          state: "seen",
          tier: "needsYou",
          reason: "agentChanges",
          open: ["agentAnswered", "agentFailed", "agentChanges"],
        });
        expect(yield* chatItem({ conversationId: elsewhere })).toStrictEqual({
          state: "new",
          tier: "worthKnowing",
          reason: "agentShared",
          open: [],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a failed run, changes, question, input or approval open after opening the chat",
    Effect.fn(
      function* () {
        const needsInput = createId();
        const waiting = createId();

        yield* seedChatItem({
          conversationId: needsInput,
          reasons: [SHARED, FAILED, NEEDS_INPUT],
        });
        yield* seedChatItem({
          conversationId: waiting,
          reasons: [CHANGES, QUESTION, APPROVAL, FINISHED],
        });

        yield* openChat(needsInput);
        yield* openChat(waiting);

        expect(yield* chatItem({ conversationId: needsInput })).toStrictEqual({
          state: "seen",
          tier: "needsYou",
          reason: "agentFailed",
          open: ["agentFailed", "agentNeedsInput"],
        });
        expect(yield* chatItem({ conversationId: waiting })).toStrictEqual({
          state: "seen",
          tier: "needsYou",
          reason: "agentChanges",
          open: ["agentChanges", "agentQuestion", "agentApproval"],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "reads the chat through the agent read marker and keeps its requests",
    Effect.fn(
      function* () {
        const conversationId = yield* brunoChat;

        yield* seedChatItem({ conversationId, reasons: [SHARED, FAILED] });

        yield* runMutator(aiClientMutators.markConversationRead, {
          args: { conversationId, readStateId: createId(), lastReadAt: AT + 10_000 },
          ctx: brunoContext,
        });

        expect(yield* chatItem({ conversationId })).toStrictEqual({
          state: "seen",
          tier: "needsYou",
          reason: "agentFailed",
          open: ["agentFailed"],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "never reads the chat later than the server's clock",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* brunoChat;
        const before = Date.now();

        yield* seedChatItem({ conversationId, reasons: [SHARED] });

        yield* runMutator(aiClientMutators.markConversationRead, {
          args: {
            conversationId,
            readStateId: createId(),
            lastReadAt: before + 365 * 24 * 3_600_000,
          },
          ctx: brunoContext,
        });

        const { readAt } = yield* db.activityItem.findFirstOrThrow({
          where: { memberId: BRUNO_MEMBER_ID, subjectId: conversationId },
          select: { readAt: true },
        });

        expect(readAt?.getTime()).toBeLessThanOrEqual(Date.now());
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "does nothing for a share key",
    Effect.fn(
      function* () {
        const conversationId = createId();

        yield* seedChatItem({ conversationId, reasons: [SHARED] });

        yield* runMutator(notificationsClientMutators.markReadByReadKey, {
          args: {
            readKey: NotificationKeys.agentConversationShare(conversationId, BRUNO_MEMBER_ID),
          },
          ctx: brunoContext,
        });

        expect(yield* chatItem({ conversationId })).toMatchObject({
          state: "new",
          reason: "agentShared",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

const startArgs = (conversationId: string) => ({
  conversationId,
  streamId: createId(),
  eventId: createUlid(Date.now()),
  assistantMessageId: createId(),
  assistantEventId: createUlid(Date.now() + 1),
  startedAt: Date.now() + 2500,
  modelProvider: "OpenAICodex" as const,
  modelId: "gpt-5.5",
  userMessage: { id: createId(), content: validParagraphContent },
});

describe("[zero.client] acting in an agent chat", () => {
  it.effect(
    "a message answers the agent for the sender only and leaves a failed run",
    Effect.fn(
      function* () {
        const conversationId = yield* brunoChat;

        yield* seedChatItem({ conversationId, reasons: [FAILED, QUESTION, NEEDS_INPUT] });
        yield* seedChatItem({
          conversationId,
          memberId: FABIA_MEMBER_ID,
          reasons: [NEEDS_INPUT],
        });

        yield* runMutator(aiClientMutators.startGeneration, {
          args: startArgs(conversationId),
          ctx: brunoContext,
        });

        expect(yield* chatItem({ conversationId })).toStrictEqual({
          state: "seen",
          tier: "needsYou",
          reason: "agentFailed",
          open: ["agentFailed"],
        });
        expect(yield* chatItem({ conversationId, memberId: FABIA_MEMBER_ID })).toStrictEqual({
          state: "new",
          tier: "needsYou",
          reason: "agentNeedsInput",
          open: ["agentNeedsInput"],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "a queued message is a reply too",
    Effect.fn(
      function* () {
        const conversationId = yield* brunoChat;

        yield* seedChatItem({ conversationId, reasons: [NEEDS_INPUT] });

        yield* runMutator(aiClientMutators.enqueueMessage, {
          args: { conversationId, id: createId(), content: validParagraphContent, position: "a1" },
          ctx: brunoContext,
        });

        expect(yield* chatItem({ conversationId })).toMatchObject({ state: "seen", open: [] });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "skipping the agent's question or connection settles both",
    Effect.fn(
      function* () {
        const { conversationId, assistantMessageId } = yield* seedLatestReply(["tool-multiChoice"]);

        yield* seedChatItem({ conversationId, reasons: [APPROVAL, QUESTION] });

        yield* runMutator(aiClientMutators.rejectClientTool, {
          args: {
            conversationId,
            messageId: assistantMessageId,
            toolCallId: "call-1",
            toolName: "multiChoice",
          },
          ctx: brunoContext,
        });

        expect(yield* chatItem({ conversationId })).toMatchObject({ state: "seen", open: [] });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "continuing a failed reply or resuming the queue is a retry that settles the failure",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const continued = yield* seedLatestReply([]);
        const resumed = yield* brunoChat;

        yield* seedChatItem({ conversationId: continued.conversationId, reasons: [FAILED] });
        yield* seedChatItem({ conversationId: resumed, reasons: [CHANGES, FAILED] });

        yield* runMutator(aiClientMutators.continueGeneration, {
          args: {
            conversationId: continued.conversationId,
            assistantMessageId: continued.assistantMessageId,
            streamId: createId(),
          },
          ctx: brunoContext,
        });
        yield* runMutator(aiClientMutators.resumeQueue, {
          args: { conversationId: resumed },
          ctx: brunoContext,
        });

        expect(yield* chatItem({ conversationId: continued.conversationId })).toMatchObject({
          state: "seen",
          open: [],
        });
        expect(yield* chatItem({ conversationId: resumed })).toStrictEqual({
          state: "seen",
          tier: "needsYou",
          reason: "agentChanges",
          open: ["agentChanges"],
        });
        expect(
          yield* db.activityRequestRecord.findMany({
            where: { memberId: BRUNO_MEMBER_ID },
            select: { requestIdentity: true, kind: true },
          }),
        ).toEqual([{ requestIdentity: "legacy:n-failed", kind: "settled" }]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "a review comment reviews the changes",
    Effect.fn(
      function* () {
        const conversationId = yield* brunoChat;

        yield* seedChatItem({ conversationId, reasons: [CHANGES] });

        yield* runMutator(reviewCommentClientMutators.add, {
          args: {
            id: createId(),
            conversationId,
            path: "src/index.ts",
            side: "additions",
            startLine: 4,
            endLine: 4,
            excerpt: ["export {};"],
            body: "Drop this export.",
          },
          ctx: brunoContext,
        });

        expect(yield* chatItem({ conversationId })).toMatchObject({ state: "seen", open: [] });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
