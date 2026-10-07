import type { HarnessSandboxSession } from "@reintersect/effect/services";
import { Context, type Option, type Ref } from "effect";

export interface CodingConversationContextValue {
  readonly conversationId: string;
  readonly triggeringUserMessageId?: string;
  readonly assistantMessageId?: Ref.Ref<string>;
  readonly attributionMemberId?: Ref.Ref<string | undefined>;
  readonly pushRules?: Ref.Ref<Option.Option<HarnessSandboxSession>>;
  readonly autoPublish?: boolean;
}

export class CodingConversationContext extends Context.Tag(
  "@reintersect/background-jobs/CodingConversationContext",
)<CodingConversationContext, CodingConversationContextValue>() {}
