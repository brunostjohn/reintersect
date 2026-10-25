import type { JSONContent } from "@tiptap/core";
import { EXECUTE_SYSTEM_EVENT_KIND } from "@reintersect/database/browser";
import { buildSortPath, clampSortPath } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { LEGACY_CONVERSATION_INSERT_DEFAULTS } from "#helpers/index";
import { assertCircleWritable, findLockedAccessiblePost } from "#mutations/lockedEntities";
import { adjustPostCounts } from "#mutations/turnState";
import { guardAgentModel } from "./agentLock.ts";
import { executeConversationTitle } from "./executeTitle.ts";
import { AGENT_MESSAGE_SCHEMA_VERSION, pendingAssistantTurn } from "./generation.ts";
import { ExecutePostArgsSchema } from "./schemas.ts";
import { upsertTranscriptRows } from "./transcript.ts";

export class ExecutePostNotFoundError extends Schema.TaggedError<ExecutePostNotFoundError>()(
  "ExecutePostNotFoundError",
  { postId: Schema.String },
) {}

export class ExecuteFocusReplyNotFoundError extends Schema.TaggedError<ExecuteFocusReplyNotFoundError>()(
  "ExecuteFocusReplyNotFoundError",
  { postId: Schema.String, focusReplyId: Schema.String },
) {}

export const aiExecuteClientMutators = {
  executePost: defineEffectMutator(
    ExecutePostArgsSchema,
    Effect.fn("ai.executePost.client")(function* ({
      args: {
        postId,
        conversationId,
        participantId,
        shareId,
        systemEventId,
        eventId,
        assistantMessageId,
        assistantEventId,
        startedAt,
        conversationType = "reintersect",
        modelProvider,
        modelId,
        reasoningEffort,
        focusReplyId,
        note,
        call,
        voiceMemo,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx.run(
        builder.memberAgentConversation.where("id", "=", conversationId).one(),
      );

      if (existing) return;

      const post = yield* findLockedAccessiblePost({ postId, ctx }).pipe(
        Effect.catchTag("NoSuchElementException", () => new ExecutePostNotFoundError({ postId })),
      );

      yield* assertCircleWritable(post.teamId);

      yield* Option.fromNullable(focusReplyId).pipe(
        Option.match({
          onNone: () => Effect.void,
          onSome: (replyId) =>
            tx
              .run(
                builder.teamMessageBoardPostComment
                  .where("id", "=", replyId)
                  .where("postId", "=", post.id)
                  .one(),
              )
              .pipe(
                Effect.andThen(Option.fromNullable),
                Effect.catchTag(
                  "NoSuchElementException",
                  () => new ExecuteFocusReplyNotFoundError({ postId, focusReplyId: replyId }),
                ),
                Effect.asVoid,
              ),
        }),
      );

      yield* guardAgentModel({ conversationType, modelProvider });

      yield* tx.mutate.memberAgentConversation.insert({
        id: conversationId,
        memberId: ctx.memberId,
        organizationId: ctx.orgId,
        purpose: "execute",
        conversationType,
        initiatedFromPostId: post.id,
        title: executeConversationTitle(post.title as JSONContent, post.aiGeneratedTitle),
        modelProvider,
        modelId,
        reasoningEffort,
        ...LEGACY_CONVERSATION_INSERT_DEFAULTS,
        hasMultipleParticipants: false,
        lastMessageAt: now,
        createdAt: now,
        updatedAt: now,
      });
      yield* tx.mutate.memberAgentConversationState.insert({
        id: conversationId,
        generationRequestedAt: now,
        generationRequestedById: ctx.memberId,
        hasError: false,
        eventCount: 2,
        messageCount: 1,
        updatedAt: now,
      });

      yield* tx.mutate.memberAgentConversationParticipant.insert({
        id: participantId,
        memberId: ctx.memberId,
        conversationId,
        lastParticipatedAt: now,
        createdAt: now,
        updatedAt: now,
      });

      yield* tx.mutate.sharedCircleToMemberAgentConversation.insert({
        id: shareId,
        teamId: post.teamId,
        conversationId,
        permission: "readWrite",
        grantedById: ctx.memberId,
        createdAt: now,
        updatedAt: now,
      });

      yield* tx.mutate.memberAgentConversationSystemEvent.insert({
        id: systemEventId,
        conversationId,
        actorId: ctx.memberId,
        kind: EXECUTE_SYSTEM_EVENT_KIND,
        data: {
          kind: EXECUTE_SYSTEM_EVENT_KIND,
          postId: post.id,
          ...(focusReplyId !== undefined && { focusReplyId }),
          ...(note !== undefined && { note }),
          ...(call !== undefined && { call }),
          ...(voiceMemo !== undefined && { voiceMemo }),
          model: {
            conversationType,
            modelProvider,
            modelId,
            ...(reasoningEffort !== undefined && { reasoningEffort }),
          },
        },
        schemaVersion: AGENT_MESSAGE_SCHEMA_VERSION,
        createdAt: now,
        updatedAt: now,
      });

      yield* tx.mutate.memberAgentConversationEvent.insert({
        id: eventId,
        conversationId,
        sortPath: eventId,
        systemEventId,
      });

      const assistantSortPath = clampSortPath({
        candidate: assistantEventId,
        lastSortPath: eventId,
        nowMs: now,
      });
      const pending = pendingAssistantTurn({
        conversationId,
        messageId: assistantMessageId,
        parentEvent: { id: assistantEventId, sortPath: assistantSortPath },
        startedAt,
      });

      yield* tx.mutate.memberAgentConversationAssistantMessage.insert({
        id: assistantMessageId,
        conversationId,
        triggeredById: ctx.memberId,
        ...pending.columns,
        modelProvider,
        modelId,
        reasoningEffort,
        createdAt: now,
        updatedAt: now,
      });

      yield* tx.mutate.memberAgentConversationEvent.insert({
        id: assistantEventId,
        conversationId,
        sortPath: assistantSortPath,
        assistantMessageId,
      });

      yield* upsertTranscriptRows({ rows: pending.rows, now });

      yield* tx.mutate.teamMessageBoardPostEvent.insert({
        id: eventId,
        kind: "agentExecutionStarted",
        rootPostId: post.id,
        sortPath: buildSortPath(null, eventId),
        actorMemberId: ctx.memberId,
        agentConversationId: conversationId,
      });
      yield* adjustPostCounts({ postId: post.id, commentDelta: 0, eventDelta: 1 }).pipe(
        Effect.catchTag("NoSuchElementException", () => new ExecutePostNotFoundError({ postId })),
      );
    }),
  ),
};
