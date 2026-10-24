import type { Array } from "effect";
import type { TypingScope } from "#schema/realtimeActivity";

export interface AgentTypingTarget {
  readonly scopes: Array.NonEmptyReadonlyArray<TypingScope>;
  readonly scopeSelfId: string;
  readonly orgId: string;
  readonly connectionId: string;
}

export interface AgentTypingConnectionOptions {
  readonly sourceReplyId: string | null;
  readonly turnId: string;
}

export interface ChatMentionTypingOptions {
  readonly orgId: string;
  readonly teamId: string;
  readonly messageId: string;
}
