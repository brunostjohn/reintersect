import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type AppStream = QueryResultType<typeof queries.appStreams.forCircle>[number];
export type AppConversation = QueryResultType<typeof queries.appStreams.conversations>[number];
