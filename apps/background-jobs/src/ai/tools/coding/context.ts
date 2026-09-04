import { Context } from "effect";

export interface CodingConversationContextValue {
  readonly conversationId: string;
  readonly triggeringUserMessageId?: string;
  readonly assistantMessageId?: string;
}

export class CodingConversationContext extends Context.Tag(
  "@reintersect/background-jobs/CodingConversationContext",
)<CodingConversationContext, CodingConversationContextValue>() {}
