import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type AppStream = QueryResultType<typeof queries.appStreams.forCircle>[number];

export type AppConversation = NonNullable<
  QueryResultType<typeof queries.appStreams.conversationByPostId>
>;
