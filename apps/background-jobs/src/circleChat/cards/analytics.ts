import type { SettledTrigger } from "@reintersect/chat-structuring/status";
import type {
  ConversationPhase,
  ConversationStatusCause,
} from "@reintersect/effect/schema/circleChat";
import type { SessionCtx } from "@reintersect/zero/helpers";
import type { CircleScope } from "#circleChat/types";
import { AnalyticsService } from "@reintersect/effect/services";
import { Cause, Effect, Option } from "effect";

export interface RecordedStatusChange {
  readonly from: ConversationPhase;
  readonly to: ConversationPhase;
  readonly cause: ConversationStatusCause;
  readonly changeId: string;
  readonly waitingOnRoom: boolean;
  readonly latencyMs: Option.Option<number>;
}

export interface CaptureCardOutcomesOptions {
  readonly circle: CircleScope;
  readonly member: SessionCtx;
  readonly postId: string;
  readonly agreementSource: "chat" | "call" | "memo";
  readonly statusChange: Option.Option<RecordedStatusChange>;
  readonly agreement: Option.Option<string>;
  readonly trigger: Option.Option<SettledTrigger>;
  readonly agreementLatencyMs: Option.Option<number>;
}

export const captureCardOutcomes = Effect.fn("circleChat.cards.analytics")(
  function* ({
    circle,
    member,
    postId,
    agreementSource,
    statusChange,
    agreement,
    trigger,
    agreementLatencyMs,
  }: CaptureCardOutcomesOptions) {
    const analytics = yield* AnalyticsService;

    const session = analytics.forSubject({
      circleId: circle.teamId,
      memberId: member.memberId,
      orgId: circle.organizationId,
      userId: member.userId,
    });

    yield* Effect.transposeMapOption(
      statusChange,
      ({ from, to, cause, changeId, waitingOnRoom, latencyMs }) =>
        session.capture("circle_chat_status_changed", {
          conversation_id: postId,
          from_phase: from,
          to_phase: to,
          cause,
          waiting_on_room: waitingOnRoom,
          ...Option.match(latencyMs, {
            onNone: () => ({}),
            onSome: (value) => ({ latency_ms: value }),
          }),
          $insert_id: `circle_chat_status_changed:${changeId}`,
        }),
    );
    yield* Effect.transposeMapOption(agreement, (agreedMessageId) =>
      session.capture("circle_chat_agreed_detected", {
        conversation_id: postId,
        source: agreementSource,
        ...Option.match(trigger, { onNone: () => ({}), onSome: (value) => ({ trigger: value }) }),
        ...Option.match(agreementLatencyMs, {
          onNone: () => ({}),
          onSome: (latencyMs) => ({ latency_ms: latencyMs }),
        }),
        $insert_id: `circle_chat_agreed_detected:${postId}:${agreedMessageId}`,
      }),
    );
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record a conversation card outcome", {
      cause: Cause.pretty(cause),
    }),
  ),
);
