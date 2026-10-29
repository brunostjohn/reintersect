import type { StoryGate } from "@reintersect/effect/schema";

export interface StorySourceTargetColumns {
  readonly postId?: string;
  readonly callId?: string;
  readonly decisionId?: string;
  readonly agentConversationId?: string;
  readonly codingSessionId?: string;
}

export interface StorySourceTarget {
  readonly columns: StorySourceTargetColumns;
  readonly sourceKey: string;
  readonly gate: StoryGate | null;
  readonly occurredAt: number;
  readonly lastActivityAt: number;
}
