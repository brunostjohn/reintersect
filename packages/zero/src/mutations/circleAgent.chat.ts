import { createId } from "@paralleldrive/cuid2";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { CIRCLE_THREAD_SYSTEM_EVENT_KIND } from "@reintersect/database/browser";
import { clampSortPath, deterministicUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  Cuid2Schema,
  ModelProviderSchema,
  ReasoningEffort,
  UlidSchema,
} from "@reintersect/effect/schema";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { isActiveTeamMember, LEGACY_CONVERSATION_INSERT_DEFAULTS } from "#helpers/index";
import { upsertMessageAttachments } from "#mutations/ai/attachments";
import { AGENT_MESSAGE_SCHEMA_VERSION, assistantTextMessage } from "#mutations/ai/generation";
import { assistantMessageColumns, upsertTranscriptRows } from "#mutations/ai/transcript";
import { assertCircleWritable, findLockedAccessiblePost } from "#mutations/lockedEntities";

interface ChatParticipantIdsOptions {
  readonly teamId: string;
  readonly askerId: string;
  readonly memberIds: ReadonlyArray<string>;
}

const chatParticipantIds = Effect.fn("circleAgent.startChat.participantIds")(function* ({
  teamId,
  askerId,
  memberIds,
}: ChatParticipantIdsOptions) {
  const tx = yield* TransactionService;

  const others = pipe(
    memberIds,
    Array.dedupe,
    Array.filter((memberId) => memberId !== askerId),
  );
  const circleMembers = yield* tx.run(
    isActiveTeamMember(
      builder.teamMember.where("teamId", "=", teamId).where("memberId", "IN", others),
    ),
  );
  const activeIds = Array.map(circleMembers, ({ memberId }) => memberId);

  return Array.prepend(
    Array.filter(others, (memberId) => Array.contains(activeIds, memberId)),
    askerId,
  );
});

export const circleAgentChatMutators = {
  startChat: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      postId: Schema.String,
      threadRootId: Schema.String,
      circleId: Schema.String,
      title: Schema.String,
      modelProvider: ModelProviderSchema,
      modelId: Schema.String,
      reasoningEffort: Schema.NullOr(ReasoningEffort),
      participantMemberIds: Schema.Array(Schema.String),
      brief: Schema.String,
      request: Schema.Struct({ messageId: Cuid2Schema, eventId: UlidSchema, content: Schema.Any }),
      attachmentIds: Schema.Array(Schema.String),
      answer: Schema.Struct({ messageId: Cuid2Schema, eventId: UlidSchema, text: Schema.String }),
      systemEventId: Cuid2Schema,
      createdAt: Schema.Int,
    }),
    Effect.fn("circleAgent.startChat.client")(function* ({
      args: {
        id,
        postId,
        threadRootId,
        circleId,
        title,
        modelProvider,
        modelId,
        reasoningEffort,
        participantMemberIds,
        brief,
        request,
        attachmentIds,
        answer,
        systemEventId,
        createdAt,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const existing = yield* tx.run(builder.memberAgentConversation.where("id", "=", id).one());

      yield* Effect.annotateCurrentSpan({ chatExisted: existing !== undefined });
      if (existing !== undefined) return { created: false };

      const post = yield* findLockedAccessiblePost({ postId, ctx }).pipe(
        Effect.filterOrFail(
          ({ teamId }) => teamId === circleId,
          () => new NoSuchElementException(),
        ),
      );

      yield* assertCircleWritable(post.teamId);

      yield* tx
        .run(
          builder.teamMessageBoardPostComment
            .where("id", "=", threadRootId)
            .where("postId", "=", post.id)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const memberIds = yield* chatParticipantIds({
        teamId: post.teamId,
        askerId: ctx.memberId,
        memberIds: participantMemberIds,
      });
      const briefEventId = deterministicUlid(createdAt, systemEventId);
      const requestSortPath = clampSortPath({
        candidate: request.eventId,
        lastSortPath: briefEventId,
        nowMs: createdAt,
      });
      const answerSortPath = clampSortPath({
        candidate: answer.eventId,
        lastSortPath: requestSortPath,
        nowMs: createdAt,
      });
      const answerMessage = assistantTextMessage({
        id: answer.messageId,
        text: answer.text,
        at: createdAt,
      });
      const answerRows = transcriptRows({
        conversationId: id,
        parentEvent: { id: answer.eventId, sortPath: answerSortPath },
        message: answerMessage,
        settled: true,
      });

      yield* tx.mutate.memberAgentConversation.insert({
        id,
        memberId: ctx.memberId,
        organizationId: ctx.orgId,
        purpose: "chat",
        conversationType: "reintersect",
        title,
        initiatedFromPostId: post.id,
        initiatedFromReplyId: threadRootId,
        modelProvider,
        modelId,
        reasoningEffort,
        ...LEGACY_CONVERSATION_INSERT_DEFAULTS,
        hasMultipleParticipants: memberIds.length > 1,
        lastRespondedAt: createdAt,
        lastRespondedById: ctx.memberId,
        lastMessageAt: createdAt,
        createdAt,
        updatedAt: createdAt,
      });
      yield* tx.mutate.memberAgentConversationState.insert({
        id,
        hasError: false,
        eventCount: 3,
        messageCount: 2,
        updatedAt: createdAt,
      });

      yield* Effect.forEach(
        memberIds,
        (memberId) =>
          tx.mutate.memberAgentConversationParticipant.insert({
            id: createId(),
            memberId,
            conversationId: id,
            lastParticipatedAt: createdAt,
            createdAt,
            updatedAt: createdAt,
          }),
        { discard: true },
      );

      yield* tx.mutate.sharedCircleToMemberAgentConversation.insert({
        id: createId(),
        teamId: post.teamId,
        conversationId: id,
        permission: "readWrite",
        grantedById: ctx.memberId,
        createdAt,
        updatedAt: createdAt,
      });

      yield* tx.mutate.memberAgentConversationSystemEvent.insert({
        id: systemEventId,
        conversationId: id,
        actorId: ctx.memberId,
        kind: CIRCLE_THREAD_SYSTEM_EVENT_KIND,
        data: { summary: brief },
        schemaVersion: AGENT_MESSAGE_SCHEMA_VERSION,
        createdAt,
        updatedAt: createdAt,
      });
      yield* tx.mutate.memberAgentConversationEvent.insert({
        id: briefEventId,
        conversationId: id,
        sortPath: briefEventId,
        systemEventId,
      });

      yield* tx.mutate.memberAgentConversationUserMessage.insert({
        id: request.messageId,
        conversationId: id,
        authorId: ctx.memberId,
        content: request.content,
        schemaVersion: AGENT_MESSAGE_SCHEMA_VERSION,
        createdAt,
        updatedAt: createdAt,
      });
      yield* upsertMessageAttachments({
        userMessageId: request.messageId,
        attachmentIds,
        now: createdAt,
      });
      yield* tx.mutate.memberAgentConversationEvent.insert({
        id: request.eventId,
        conversationId: id,
        sortPath: requestSortPath,
        userMessageId: request.messageId,
      });

      yield* tx.mutate.memberAgentConversationAssistantMessage.insert({
        id: answer.messageId,
        conversationId: id,
        triggeredById: ctx.memberId,
        ...assistantMessageColumns({ message: answerMessage, rows: answerRows }),
        completedAt: createdAt,
        modelProvider,
        modelId,
        reasoningEffort,
        createdAt,
        updatedAt: createdAt,
      });
      yield* tx.mutate.memberAgentConversationEvent.insert({
        id: answer.eventId,
        conversationId: id,
        sortPath: answerSortPath,
        assistantMessageId: answer.messageId,
      });
      yield* upsertTranscriptRows({ rows: answerRows, now: createdAt });

      return { created: true };
    }),
  ),
};
