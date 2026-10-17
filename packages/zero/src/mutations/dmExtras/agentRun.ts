import { clampSortPath } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  ConversationTypeSchema,
  Cuid2Schema,
  ModelProviderSchema,
  ReasoningEffort,
  UlidSchema,
} from "@reintersect/effect/schema";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { LEGACY_CONVERSATION_INSERT_DEFAULTS } from "#helpers/index";
import { guardAgentModel } from "#mutations/ai/agentLock";
import { AGENT_MESSAGE_SCHEMA_VERSION, pendingAssistantTurn } from "#mutations/ai/generation";
import { upsertTranscriptRows } from "#mutations/ai/transcript";
import { directMessagesBetween } from "#mutations/message.utils";

export const DM_AGENT_RUN_TITLE_MAX_LENGTH = 80;

export const StartDmAgentRunArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
  directMessageId: Schema.String,
  partnerMemberId: Schema.String,
  title: Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(DM_AGENT_RUN_TITLE_MAX_LENGTH)),
  ownerParticipantId: Cuid2Schema,
  partnerParticipantId: Cuid2Schema,
  shareId: Cuid2Schema,
  request: Schema.Struct({ messageId: Cuid2Schema, eventId: UlidSchema, content: Schema.Any }),
  answer: Schema.Struct({ messageId: Cuid2Schema, eventId: UlidSchema }),
  startedAt: Schema.Int,
  conversationType: ConversationTypeSchema,
  modelProvider: ModelProviderSchema,
  modelId: Schema.String,
  reasoningEffort: Schema.optional(ReasoningEffort),
});

export const startDmAgentRun = defineEffectMutator(
  StartDmAgentRunArgsSchema,
  Effect.fn("dmExtras.startDmAgentRun")(function* ({
    args: {
      conversationId,
      directMessageId,
      partnerMemberId,
      title,
      ownerParticipantId,
      partnerParticipantId,
      shareId,
      request,
      answer,
      startedAt,
      conversationType,
      modelProvider,
      modelId,
      reasoningEffort,
    },
    ctx,
  }) {
    const tx = yield* TransactionService;

    const existing = yield* tx.run(
      builder.memberAgentConversation.where("id", "=", conversationId).one(),
    );

    if (existing !== undefined) return { created: false };

    if (partnerMemberId === ctx.memberId) {
      return yield* new NotAllowedException({ message: "A run needs two people to share it" });
    }

    yield* tx
      .run(
        directMessagesBetween({ memberId: ctx.memberId, partnerId: partnerMemberId })
          .where("id", "=", directMessageId)
          .where("kind", "=", "message")
          .one(),
      )
      .pipe(Effect.andThen(Option.fromNullable));
    yield* tx
      .run(
        builder.member
          .where("id", "=", partnerMemberId)
          .where("organizationId", "=", ctx.orgId)
          .where("deactivated", "=", false)
          .one(),
      )
      .pipe(Effect.andThen(Option.fromNullable));
    yield* guardAgentModel({ conversationType, modelProvider });

    const answerSortPath = clampSortPath({
      candidate: answer.eventId,
      lastSortPath: request.eventId,
      nowMs: startedAt,
    });
    const pending = pendingAssistantTurn({
      conversationId,
      messageId: answer.messageId,
      parentEvent: { id: answer.eventId, sortPath: answerSortPath },
      startedAt,
    });

    yield* tx.mutate.memberAgentConversation.insert({
      id: conversationId,
      memberId: ctx.memberId,
      organizationId: ctx.orgId,
      purpose: "execute",
      conversationType,
      initiatedFromDirectMessageId: directMessageId,
      title,
      modelProvider,
      modelId,
      reasoningEffort,
      ...LEGACY_CONVERSATION_INSERT_DEFAULTS,
      hasMultipleParticipants: false,
      lastMessageAt: startedAt,
      createdAt: startedAt,
      updatedAt: startedAt,
    });
    yield* tx.mutate.memberAgentConversationState.insert({
      id: conversationId,
      generationRequestedAt: startedAt,
      generationRequestedById: ctx.memberId,
      hasError: false,
      eventCount: 2,
      messageCount: 2,
      updatedAt: startedAt,
    });
    yield* tx.mutate.memberAgentConversationParticipant.insert({
      id: ownerParticipantId,
      memberId: ctx.memberId,
      conversationId,
      lastParticipatedAt: startedAt,
      createdAt: startedAt,
      updatedAt: startedAt,
    });
    yield* tx.mutate.memberAgentConversationParticipant.insert({
      id: partnerParticipantId,
      memberId: partnerMemberId,
      conversationId,
      lastParticipatedAt: startedAt,
      sharedAt: startedAt,
      createdAt: startedAt,
      updatedAt: startedAt,
    });
    yield* tx.mutate.sharedMemberToMemberAgentConversation.insert({
      id: shareId,
      memberId: partnerMemberId,
      conversationId,
      permission: "readWrite",
      grantedById: ctx.memberId,
      createdAt: startedAt,
      updatedAt: startedAt,
    });

    yield* tx.mutate.memberAgentConversationUserMessage.insert({
      id: request.messageId,
      conversationId,
      authorId: ctx.memberId,
      content: request.content,
      schemaVersion: AGENT_MESSAGE_SCHEMA_VERSION,
      createdAt: startedAt,
      updatedAt: startedAt,
    });
    yield* tx.mutate.memberAgentConversationEvent.insert({
      id: request.eventId,
      conversationId,
      sortPath: request.eventId,
      userMessageId: request.messageId,
    });

    yield* tx.mutate.memberAgentConversationAssistantMessage.insert({
      id: answer.messageId,
      conversationId,
      triggeredById: ctx.memberId,
      ...pending.columns,
      modelProvider,
      modelId,
      reasoningEffort,
      createdAt: startedAt,
      updatedAt: startedAt,
    });
    yield* tx.mutate.memberAgentConversationEvent.insert({
      id: answer.eventId,
      conversationId,
      sortPath: answerSortPath,
      assistantMessageId: answer.messageId,
    });
    yield* upsertTranscriptRows({ rows: pending.rows, now: startedAt });

    return { created: true };
  }),
);
