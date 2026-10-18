import type { ConversationPhase } from "@reintersect/effect/schema";

export interface HomeBriefConversationContext {
  readonly postId: string;
  readonly state: {
    readonly phase: ConversationPhase;
    readonly whereStands: string | null;
    readonly agreedStatement: string | null;
  } | null;
  readonly decision: {
    readonly title: string;
    readonly summary: string;
    readonly recordedAt: string;
  } | null;
  readonly messages: ReadonlyArray<{
    readonly author: string;
    readonly text: string;
    readonly at: string;
  }>;
}
