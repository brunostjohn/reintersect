import type { ConversationPhase } from "@reintersect/effect/schema/circleChat";
import type { Effect, Option } from "effect";
import type { loadChatMessage } from "#notifications/circleChat/message";

export interface ChatNotificationCircle {
  readonly teamId: string;
  readonly organizationId: string;
  readonly slug: string;
  readonly label: string;
}

export interface ScheduleChatBurstNotificationsOptions {
  readonly teamId: string;
  readonly messageIds: ReadonlyArray<string>;
}

export interface StatusChangeNotificationRequest {
  readonly teamId: string;
  readonly postId: string;
  readonly changeId: string;
}

export interface LoopDigestFlushRequest {
  readonly teamId: string;
  readonly delayMs: number;
  readonly idempotencyKey: string;
}

export interface LoopDigestRange {
  readonly teamId: string;
  readonly afterActivityId: string | null;
  readonly throughActivityId: string;
}

export interface LoopChangeEntry {
  readonly changeId: string;
  readonly changedAt: number;
  readonly postId: string;
  readonly title: string;
  readonly phase: ConversationPhase;
  readonly statusLabel: Option.Option<string>;
  readonly activityId: string;
}

export interface WaitingChange {
  readonly id: string;
  readonly postId: string;
  readonly toPhase: ConversationPhase;
  readonly whyMessageId: string | null;
  readonly evidenceMessageIds: ReadonlyArray<string>;
}

export type ChatMessageForNotification = Effect.Effect.Success<ReturnType<typeof loadChatMessage>>;

export interface AgreedChange {
  readonly id: string;
  readonly postId: string;
  readonly fromPhase: ConversationPhase | null;
  readonly toPhase: ConversationPhase;
  readonly card: { readonly agreedAt: Date | null };
}
