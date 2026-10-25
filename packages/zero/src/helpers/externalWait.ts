import type { LiveSchema, Query } from "@reintersect/database/zero";

export const EXTERNAL_WAITS_PER_CONVERSATION_MAX = 20;

export const openExternalWaits = <TReturn, TPinned extends string = never>(
  q: Query<"conversationExternalWait", LiveSchema, TReturn, TPinned>,
) =>
  q
    .where("resolvedAt", "IS", null)
    .orderBy("since", "asc")
    .limit(EXTERNAL_WAITS_PER_CONVERSATION_MAX)
    .related("person");

export const externalWaitHistory = <TReturn, TPinned extends string = never>(
  q: Query<"conversationExternalWait", LiveSchema, TReturn, TPinned>,
) => q.orderBy("since", "desc").limit(EXTERNAL_WAITS_PER_CONVERSATION_MAX).related("person");
