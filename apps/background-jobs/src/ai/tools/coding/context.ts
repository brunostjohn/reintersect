import { Context, type Ref } from "effect";

export interface CodingConversationContextValue {
  readonly conversationId: string;
  readonly triggeringUserMessageId?: string;
  readonly assistantMessageId?: Ref.Ref<string>;
  readonly attributionMemberId?: Ref.Ref<string | undefined>;
}

export class CodingConversationContext extends Context.Tag(
  "@reintersect/background-jobs/CodingConversationContext",
)<CodingConversationContext, CodingConversationContextValue>() {}
