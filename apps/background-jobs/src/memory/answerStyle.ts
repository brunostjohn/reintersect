import type { MemoryRecordOperation, MemoryScope } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import type { ReasoningEffort } from "#ai";
import type { GenerationObservability } from "#ai/generationObservability";
import {
  AgentMemory,
  MEMORY_PIPELINE_VERSION,
  normalizeMemoryText,
  scopeKey,
} from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { profileName } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { generateObject } from "#ai";
import {
  ANSWER_STYLE_PROMPT_VERSION,
  AnswerStyleWireSchema,
  createAnswerStylePrompt,
} from "#memory/answerStylePrompt";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { withMemorySummaryRetry } from "#memory/model";
import { applyNearDuplicates } from "#memory/nearDuplicates";
import { MEMORY_MODEL_RETRY_POLICY_VERSION } from "#memory/observability";
import { MemoryScheduling } from "#memory/scheduling";
import { isPrivateConversation } from "#services/conversationPrivacy";
import { SearchSyncScheduler } from "#services/searchSync";

const ANSWER_STYLE_JOB = "learn-answer-style";

const ANSWER_STYLE_MODEL = "openai/gpt-5.6-luna";

const ANSWER_STYLE_REASONING: ReasoningEffort = "low";

const ANSWER_STYLE_TEXT_MAX_CHARS = 600;

const ANSWER_STYLE_OBSERVABILITY = {
  spanName: "memory_answer_style_initial",
  prompt: { name: "memory-answer-style", version: ANSWER_STYLE_PROMPT_VERSION },
  properties: {
    feature: "agent-memory",
    memory_stage: "answer_style",
    memory_call: "initial",
    reasoning_effort: ANSWER_STYLE_REASONING,
    pipeline_version: MEMORY_PIPELINE_VERSION,
    retry_policy_version: MEMORY_MODEL_RETRY_POLICY_VERSION,
  },
} satisfies GenerationObservability;

const FEEDBACK_SELECT = {
  memberId: true,
  rating: true,
  reason: true,
  assistantMessageId: true,
  assistantMessage: {
    select: {
      conversationId: true,
      conversation: {
        select: {
          memberId: true,
          organizationId: true,
          hasMultipleParticipants: true,
          member: {
            select: { userId: true, user: { select: { firstName: true, lastName: true } } },
          },
          _count: { select: { sharedWithMembers: true, sharedWithCircles: true } },
        },
      },
    },
  },
} satisfies Prisma.MemberAgentConversationMessageFeedbackSelect;

type FeedbackRow = Prisma.MemberAgentConversationMessageFeedbackGetPayload<{
  select: typeof FEEDBACK_SELECT;
}>;

const styleRuleText = (preference: string) =>
  pipe(
    normalizeMemoryText(preference).slice(0, ANSWER_STYLE_TEXT_MAX_CHARS),
    Option.liftPredicate((text) => text.length > 0),
  );

interface AnswerStyleOperationOptions {
  readonly assistantMessageId: string;
  readonly conversationId: string;
  readonly memberId: string;
  readonly now: Date;
  readonly scope: MemoryScope;
  readonly text: string;
}

const answerStyleOperation = ({
  assistantMessageId,
  conversationId,
  memberId,
  now,
  scope,
  text,
}: AnswerStyleOperationOptions): MemoryRecordOperation => ({
  operation: "add",
  memory: {
    scope,
    kind: "preference",
    text,
    salience: "core",
    aboutMemberId: memberId,
    validUntil: null,
    dueAt: null,
    tag: "answer_style",
    entities: [],
    relations: [],
    provenance: [
      {
        source: { sourceKind: "agentConversation", conversationId, assistantMessageId },
        authorMemberId: memberId,
        observedAt: now,
        quote: null,
      },
    ],
    extractionVersion: null,
    recordedAt: now,
  },
});

const eligibleFeedback = (feedback: FeedbackRow) => {
  const { conversation } = feedback.assistantMessage;
  const reason = feedback.reason?.trim() ?? "";

  if (feedback.rating !== "Down" || reason.length === 0) return Option.none<string>();
  if (feedback.memberId !== conversation.memberId) return Option.none<string>();
  if (!isPrivateConversation(conversation, feedback.memberId)) return Option.none<string>();

  return Option.some(reason);
};

export interface LearnAnswerStyleOptions {
  readonly feedbackId: string;
}

export const learnAnswerStyle = Effect.fn("memory.answerStyle.learn")(function* ({
  feedbackId,
}: LearnAnswerStyleOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;
  const analytics = yield* AnalyticsService;
  const memoryScheduling = yield* MemoryScheduling;
  const searchSync = yield* SearchSyncScheduler;

  const found = yield* db.memberAgentConversationMessageFeedback
    .findUnique({ where: { id: feedbackId }, select: FEEDBACK_SELECT })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return;

  const feedback = found.value;
  const { conversation, conversationId } = feedback.assistantMessage;
  const { organizationId } = conversation;
  const reason = eligibleFeedback(feedback);

  if (Option.isNone(reason)) return;

  const extrasOn = yield* memoryExtrasOn({
    job: ANSWER_STYLE_JOB,
    organizationId,
    userId: conversation.member.userId,
  });

  if (!extrasOn) return;

  const generated = yield* generateObject({
    model: ANSWER_STYLE_MODEL,
    prompt: createAnswerStylePrompt({
      personName: profileName(conversation.member.user),
      reason: reason.value,
    }),
    schema: AnswerStyleWireSchema,
    reasoningEffort: ANSWER_STYLE_REASONING,
    observability: ANSWER_STYLE_OBSERVABILITY,
  }).pipe(withMemorySummaryRetry);
  const rule = Option.flatMap(Option.fromNullable(generated.value.preference), styleRuleText);
  const scope: MemoryScope = {
    kind: "member",
    organizationId,
    memberId: conversation.memberId,
  };
  const now = new Date(yield* Clock.currentTimeMillis);
  const operations = Option.toArray(
    Option.map(rule, (text) =>
      answerStyleOperation({
        assistantMessageId: feedback.assistantMessageId,
        conversationId,
        memberId: conversation.memberId,
        now,
        scope,
        text,
      }),
    ),
  );
  const near = yield* applyNearDuplicates({ operations, organizationId });
  const recorded = yield* agentMemory.record({
    extractionVersion: null,
    operations: near.operations,
    organizationId,
  });
  const syncIds = Array.dedupe([
    ...recorded.added.map(({ id }) => id),
    ...recorded.superseded.map(({ previousId }) => previousId),
  ]);

  yield* Effect.forEach(syncIds, (memoryId) => searchSync.scheduleMemorySync(memoryId), {
    concurrency: 1,
    discard: true,
  });
  yield* memoryScheduling
    .scheduleProfileRefresh({ organizationId, scopeKey: scopeKey(scope) })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(recorded.touchedScopes)));
  yield* analytics
    .forSubject({
      memberId: conversation.memberId,
      orgId: organizationId,
      userId: conversation.member.userId,
    })
    .capture("agent_answer_style_learned", {
      $insert_id: `answer-style-feedback-${feedbackId}`,
      source: "feedback",
      conversation_id: conversationId,
      message_id: feedback.assistantMessageId,
      recorded: recorded.added.length > 0,
      superseded: recorded.superseded.length,
    });
});
