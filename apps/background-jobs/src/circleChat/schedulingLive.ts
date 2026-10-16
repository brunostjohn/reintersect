import type {
  AppConversationAgreedPayload,
  AppConversationUpdatedPayload,
  AppMessageFiledPayload,
} from "#apps/events/schemas";
import type { KeyedAppEvent } from "#apps/events/types";
import type { CircleAgentTurnPayload } from "#circleAgent/turnRunTypes";
import type { CallTopicsPayload } from "#circleChat/callTopics/schema";
import type { ConversationStatusEventPayload } from "#circleChat/status/schema";
import {
  APP_CONVERSATION_UPDATED_DELAY,
  APP_STRUCTURE_EVENT_JOB_OPTIONS,
  appConversationUpdatedDeduplication,
} from "@reintersect/effect/services";
import { Duration, Effect, Layer, Option } from "effect";
import { TURN_RETRY_OPTIONS } from "#circleAgent/scheduler";
import { CALL_TOPICS_JOB_OPTIONS, callTopicsKey } from "#circleChat/callTopics/schema";
import { CircleChatScheduling } from "#circleChat/scheduling";
import { STATUS_EVENT_JOB_OPTIONS, statusEventKey } from "#circleChat/status/schema";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

export const CircleChatSchedulingLive = Layer.effect(
  CircleChatScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      statusEvent: (payload: ConversationStatusEventPayload) =>
        schedule("apply-conversation-status-event", {
          payload,
          idempotencyKey: statusEventKey(payload),
          ...STATUS_EVENT_JOB_OPTIONS,
        }).pipe(Effect.asVoid),
      callTopics: (payload: CallTopicsPayload) =>
        schedule("structure-call-topics", {
          payload,
          idempotencyKey: callTopicsKey(payload),
          ...CALL_TOPICS_JOB_OPTIONS,
        }).pipe(Effect.asVoid),
      agentTurn: (payload: CircleAgentTurnPayload) =>
        schedule("circle-agent-turn", {
          payload,
          idempotencyKey: Option.match(Option.fromNullable(payload.sourceReplyId), {
            onNone: () => `circle-agent-post-${payload.postId}`,
            onSome: (replyId) => `circle-agent-reply-${replyId}`,
          }),
          ...TURN_RETRY_OPTIONS,
        }).pipe(Effect.asVoid),
      appMessageFiled: ({ key, payload }: KeyedAppEvent<AppMessageFiledPayload>) =>
        schedule("emit-app-message-filed-events", {
          payload,
          idempotencyKey: key,
          ...APP_STRUCTURE_EVENT_JOB_OPTIONS,
        }).pipe(Effect.asVoid),
      appConversationUpdated: (payload: AppConversationUpdatedPayload) =>
        schedule("emit-app-conversation-updated-events", {
          payload,
          delay: Duration.toMillis(APP_CONVERSATION_UPDATED_DELAY),
          deduplication: appConversationUpdatedDeduplication(payload.postId),
          ...APP_STRUCTURE_EVENT_JOB_OPTIONS,
        }).pipe(Effect.asVoid),
      appConversationAgreed: ({ key, payload }: KeyedAppEvent<AppConversationAgreedPayload>) =>
        schedule("emit-app-conversation-agreed-events", {
          payload,
          idempotencyKey: key,
          ...APP_STRUCTURE_EVENT_JOB_OPTIONS,
        }).pipe(Effect.asVoid),
    };
  }),
);
