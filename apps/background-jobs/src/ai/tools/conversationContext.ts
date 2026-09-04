import type { Effect } from "effect";
import { Context } from "effect";

export interface AgentConversationContextValue {
  readonly conversationId: string;
  readonly todoSemaphore: Effect.Semaphore;
}

export class AgentConversationContext extends Context.Tag(
  "@reintersect/background-jobs/AgentConversationContext",
)<AgentConversationContext, AgentConversationContextValue>() {}
