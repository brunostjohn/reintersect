import type { LiveSchema, Query, Row } from "@reintersect/database/zero";

type ConversationRow = Row<LiveSchema["tables"]["memberAgentConversation"]>;

type PostRow = Row<LiveSchema["tables"]["teamMessageBoardPost"]>;

type AppStreamRow = Row<LiveSchema["tables"]["appStream"]>;

export type ConversationStateRow = Row<LiveSchema["tables"]["memberAgentConversationState"]>;

export type PostCountsRow = Row<LiveSchema["tables"]["teamMessageBoardPostCounts"]>;

export type AppStreamActivityRow = Row<LiveSchema["tables"]["appStreamActivity"]>;

export type ConversationTurnState = Omit<ConversationStateRow, "id" | "updatedAt">;

export type PostCounts = Omit<PostCountsRow, "id" | "updatedAt">;

export type AppStreamActivity = Omit<AppStreamActivityRow, "id" | "updatedAt">;

type LegacyConversationColumns = Pick<
  ConversationRow,
  | "legacyOngoingStreamId"
  | "legacyGenerationRequestedAt"
  | "legacyGenerationRequestedById"
  | "legacyHasError"
  | "legacyQueuePausedAt"
  | "legacyEventCount"
  | "legacyMessageCount"
  | "legacyTodos"
  | "legacyTodoListVersion"
  | "legacyTodoListCompletedAt"
>;

export interface ConversationTurnStateSource extends LegacyConversationColumns {
  readonly state: ConversationStateRow | null | undefined;
}

export interface PostCountsSource
  extends Pick<
    PostRow,
    "legacyCommentCount" | "legacyEventCount" | "legacyAppEventCount" | "lastAppActivityAt"
  > {
  readonly counts: PostCountsRow | null | undefined;
}

export interface AppStreamActivitySource
  extends Pick<AppStreamRow, "legacyLastEventAt" | "legacyEventCount"> {
  readonly activity: AppStreamActivityRow | null | undefined;
}

export const LEGACY_CONVERSATION_INSERT_DEFAULTS = {
  legacyHasError: false,
  legacyEventCount: 0,
  legacyMessageCount: 0,
} satisfies Partial<ConversationRow>;

export const LEGACY_POST_INSERT_DEFAULTS = {
  legacyCommentCount: 0,
  legacyEventCount: 0,
  legacyAppEventCount: 0,
} satisfies Partial<PostRow>;

export const LEGACY_APP_STREAM_INSERT_DEFAULTS = {
  legacyEventCount: 0,
} satisfies Partial<AppStreamRow>;

export const withConversationState = <TReturn, TPinned extends string = never>(
  q: Query<"memberAgentConversation", LiveSchema, TReturn, TPinned>,
) => q.related("state");

export const withPostCounts = <TReturn, TPinned extends string = never>(
  q: Query<"teamMessageBoardPost", LiveSchema, TReturn, TPinned>,
) => q.related("counts");

export const withAppStreamActivity = <TReturn, TPinned extends string = never>(
  q: Query<"appStream", LiveSchema, TReturn, TPinned>,
) => q.related("activity");

export const conversationTurnState = ({
  state,
  ...legacy
}: ConversationTurnStateSource): ConversationTurnState =>
  state ?? {
    ongoingStreamId: legacy.legacyOngoingStreamId,
    generationRequestedAt: legacy.legacyGenerationRequestedAt,
    generationRequestedById: legacy.legacyGenerationRequestedById,
    hasError: legacy.legacyHasError,
    queuePausedAt: legacy.legacyQueuePausedAt,
    eventCount: legacy.legacyEventCount,
    messageCount: legacy.legacyMessageCount,
    todos: legacy.legacyTodos,
    todoListVersion: legacy.legacyTodoListVersion,
    todoListCompletedAt: legacy.legacyTodoListCompletedAt,
  };

export const postCounts = ({
  counts,
  legacyCommentCount,
  legacyEventCount,
  legacyAppEventCount,
  lastAppActivityAt,
}: PostCountsSource): PostCounts =>
  counts ?? {
    commentCount: legacyCommentCount,
    eventCount: legacyEventCount,
    appEventCount: legacyAppEventCount,
    lastAppEventAt: lastAppActivityAt,
  };

export const appStreamActivity = ({
  activity,
  legacyLastEventAt,
  legacyEventCount,
}: AppStreamActivitySource): AppStreamActivity =>
  activity ?? { lastEventAt: legacyLastEventAt, eventCount: legacyEventCount };

const runningState = <T extends Query<"memberAgentConversationState", LiveSchema>>(state: T) =>
  state.where(({ cmp, or }) =>
    or(cmp("ongoingStreamId", "IS NOT", null), cmp("generationRequestedAt", "IS NOT", null)),
  );

const failedState = <T extends Query<"memberAgentConversationState", LiveSchema>>(state: T) =>
  state.where("hasError", "=", true);

export const runningConversations = <TReturn, TPinned extends string = never>(
  q: Query<"memberAgentConversation", LiveSchema, TReturn, TPinned>,
) =>
  q.where(({ cmp, exists, or }) =>
    or(
      exists("state", runningState, { flip: false }),
      cmp("legacyOngoingStreamId", "IS NOT", null),
      cmp("legacyGenerationRequestedAt", "IS NOT", null),
    ),
  );

export const failedConversations = <TReturn, TPinned extends string = never>(
  q: Query<"memberAgentConversation", LiveSchema, TReturn, TPinned>,
) =>
  q.where(({ cmp, exists, or }) =>
    or(exists("state", failedState, { flip: false }), cmp("legacyHasError", "=", true)),
  );

export const appStreamsWithEventsSince = <TReturn, TPinned extends string = never>(
  q: Query<"appStream", LiveSchema, TReturn, TPinned>,
  since: number,
) =>
  q.where(({ cmp, exists, or }) =>
    or(
      exists("activity", (activity) => activity.where("lastEventAt", ">", since), {
        flip: false,
      }),
      cmp("legacyLastEventAt", ">", since),
    ),
  );
