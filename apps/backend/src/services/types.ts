import type { TypingScope } from "@reintersect/effect/schema";
import type { Duration } from "effect";

export interface ActivityActor {
  memberId: string;
  connectionId: string;
}

export interface TypingSignalOptions {
  scope: TypingScope;
  actor: ActivityActor;
  orgId: string;
  /**
   * Skip the org invalidation publish. Used for heartbeat refreshes where the
   * typer set did not change; TTL-expiry drift is healed by the broker's
   * periodic self-heal instead.
   */
  silent?: boolean;
}

export interface ViewingSignalOptions {
  postId: string;
  actor: ActivityActor;
  orgId: string;
  /**
   * Skip the org invalidation publish. Used for heartbeat refreshes where the
   * viewer set did not change; TTL-expiry drift is healed by subscribers'
   * periodic self-heal instead.
   */
  silent?: boolean;
}

export interface MessageViewingSignalOptions {
  memberId: string;
  actor: ActivityActor;
}

export interface AgentConversationViewingSignalOptions {
  conversationId: string;
  actor: ActivityActor;
}

export interface CircleChatViewingSignalOptions {
  teamId: string;
  actor: ActivityActor;
}

export interface FocusSignalOptions {
  actor: ActivityActor;
}

export interface OnlineSignalOptions {
  actor: ActivityActor;
  orgId: string;
}

export interface OnlinePulseOptions extends OnlineSignalOptions {
  idle: boolean;
  silent?: boolean;
}

export interface WriteSignalOptions {
  key: string;
  actor: ActivityActor;
  ttl: Duration.Duration;
}

export interface PublishSignalOptions extends WriteSignalOptions {
  orgId: string;
  scopeKey: string;
}

export interface RemoveSignalOptions {
  key: string;
  actor: ActivityActor;
  orgId: string;
  scopeKey: string;
}
