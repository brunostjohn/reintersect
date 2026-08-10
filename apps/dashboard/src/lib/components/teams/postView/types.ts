import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type ConversationEvent = NonNullable<
  QueryResultType<typeof queries.events.conversationEvents>
>[number];

export type ConversationEventReply = NonNullable<ConversationEvent["reply"]>;
