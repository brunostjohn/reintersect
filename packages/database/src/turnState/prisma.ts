import { Prisma } from "@reintersect/database/generatedClient";
import { Schema } from "effect";

const CONVERSATION_STATE_FIELDS = {
  ongoingStreamId: true,
  generationRequestedAt: true,
  generationRequestedById: true,
  hasError: true,
  queuePausedAt: true,
  eventCount: true,
  messageCount: true,
  todos: true,
  todoListVersion: true,
  todoListCompletedAt: true,
} satisfies Prisma.MemberAgentConversationStateSelect;

export const conversationTurnStateSelect = {
  legacyOngoingStreamId: true,
  legacyGenerationRequestedAt: true,
  legacyGenerationRequestedById: true,
  legacyHasError: true,
  legacyQueuePausedAt: true,
  legacyEventCount: true,
  legacyMessageCount: true,
  legacyTodos: true,
  legacyTodoListVersion: true,
  legacyTodoListCompletedAt: true,
  state: { select: CONVERSATION_STATE_FIELDS },
} satisfies Prisma.MemberAgentConversationSelect;

export type ConversationTurnStateRow = Prisma.MemberAgentConversationGetPayload<{
  select: typeof conversationTurnStateSelect;
}>;

export type ConversationTurnState = NonNullable<ConversationTurnStateRow["state"]>;

export const conversationTurnState = ({
  state,
  ...legacy
}: ConversationTurnStateRow): ConversationTurnState =>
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

export const postCountsSelect = {
  legacyCommentCount: true,
  legacyEventCount: true,
  legacyAppEventCount: true,
  lastAppActivityAt: true,
  updatedAt: true,
  counts: {
    select: {
      commentCount: true,
      eventCount: true,
      appEventCount: true,
      lastAppEventAt: true,
      updatedAt: true,
    },
  },
} satisfies Prisma.TeamMessageBoardPostSelect;

export type PostCountsRow = Prisma.TeamMessageBoardPostGetPayload<{
  select: typeof postCountsSelect;
}>;

export type PostCounts = NonNullable<PostCountsRow["counts"]>;

export const postCounts = ({
  counts,
  legacyCommentCount,
  legacyEventCount,
  legacyAppEventCount,
  lastAppActivityAt,
  updatedAt,
}: PostCountsRow): PostCounts =>
  counts ?? {
    commentCount: legacyCommentCount,
    eventCount: legacyEventCount,
    appEventCount: legacyAppEventCount,
    lastAppEventAt: lastAppActivityAt,
    updatedAt,
  };

export const appStreamActivitySelect = {
  legacyLastEventAt: true,
  legacyEventCount: true,
  activity: { select: { lastEventAt: true, eventCount: true } },
} satisfies Prisma.AppStreamSelect;

export type AppStreamActivityRow = Prisma.AppStreamGetPayload<{
  select: typeof appStreamActivitySelect;
}>;

export type AppStreamActivity = NonNullable<AppStreamActivityRow["activity"]>;

export const appStreamActivity = ({
  activity,
  legacyLastEventAt,
  legacyEventCount,
}: AppStreamActivityRow): AppStreamActivity =>
  activity ?? { lastEventAt: legacyLastEventAt, eventCount: legacyEventCount };

export const liveGenerationStateWhere = {
  ongoingStreamId: { not: null },
  conversation: { deletedAt: null },
} satisfies Prisma.MemberAgentConversationStateWhereInput;

export const CreatedRowsSchema = Schema.Tuple(Schema.Struct({ created: Schema.Number }));

export const ensureConversationStateSql = (conversationIds: ReadonlyArray<string>) => Prisma.sql`
  WITH locked AS (
    SELECT
      conversation."id", conversation."ongoingStreamId", conversation."generationRequestedAt",
      conversation."generationRequestedById", conversation."hasError", conversation."queuePausedAt",
      conversation."eventCount", conversation."messageCount", conversation."todos",
      conversation."todoListVersion", conversation."todoListCompletedAt", conversation."updatedAt"
    FROM "MemberAgentConversation" AS conversation
    WHERE conversation."id" = ANY(${[...conversationIds]}::text[])
      AND NOT EXISTS (
        SELECT 1 FROM "MemberAgentConversationState" AS state WHERE state."id" = conversation."id"
      )
    ORDER BY conversation."id"
    FOR NO KEY UPDATE
  ),
  inserted AS (
    INSERT INTO "MemberAgentConversationState" (
      "id", "ongoingStreamId", "generationRequestedAt", "generationRequestedById", "hasError",
      "queuePausedAt", "eventCount", "messageCount", "todos", "todoListVersion",
      "todoListCompletedAt", "updatedAt"
    )
    SELECT
      locked."id", locked."ongoingStreamId", locked."generationRequestedAt",
      locked."generationRequestedById", locked."hasError", locked."queuePausedAt",
      locked."eventCount", locked."messageCount", locked."todos", locked."todoListVersion",
      locked."todoListCompletedAt", locked."updatedAt"
    FROM locked
    ON CONFLICT ("id") DO NOTHING
    RETURNING "id"
  ),
  reset AS (
    UPDATE "MemberAgentConversation" AS conversation
    SET "ongoingStreamId" = NULL,
        "generationRequestedAt" = NULL,
        "generationRequestedById" = NULL,
        "hasError" = false,
        "queuePausedAt" = NULL
    FROM inserted
    WHERE conversation."id" = inserted."id"
      AND (
        conversation."ongoingStreamId" IS NOT NULL
        OR conversation."generationRequestedAt" IS NOT NULL
        OR conversation."generationRequestedById" IS NOT NULL
        OR conversation."hasError"
        OR conversation."queuePausedAt" IS NOT NULL
      )
  )
  SELECT count(*)::int AS "created" FROM inserted`;

export const ensurePostCountsSql = (postIds: ReadonlyArray<string>) => Prisma.sql`
  WITH locked AS (
    SELECT post."id", post."commentCount", post."eventCount", post."appEventCount",
      post."lastAppActivityAt", post."updatedAt"
    FROM "TeamMessageBoardPost" AS post
    WHERE post."id" = ANY(${[...postIds]}::text[])
      AND NOT EXISTS (
        SELECT 1 FROM "TeamMessageBoardPostCounts" AS counts WHERE counts."id" = post."id"
      )
    ORDER BY post."id"
    FOR NO KEY UPDATE
  ),
  inserted AS (
    INSERT INTO "TeamMessageBoardPostCounts" (
      "id", "commentCount", "eventCount", "appEventCount", "lastAppEventAt", "updatedAt"
    )
    SELECT locked."id", locked."commentCount", locked."eventCount", locked."appEventCount",
      locked."lastAppActivityAt", locked."updatedAt"
    FROM locked
    ON CONFLICT ("id") DO NOTHING
    RETURNING "id"
  )
  SELECT count(*)::int AS "created" FROM inserted`;

export const ensureAppStreamActivitySql = (appStreamIds: ReadonlyArray<string>) => Prisma.sql`
  WITH locked AS (
    SELECT stream."id", stream."lastEventAt", stream."eventCount", stream."updatedAt"
    FROM "AppStream" AS stream
    WHERE stream."id" = ANY(${[...appStreamIds]}::text[])
      AND NOT EXISTS (
        SELECT 1 FROM "AppStreamActivity" AS activity WHERE activity."id" = stream."id"
      )
    ORDER BY stream."id"
    FOR NO KEY UPDATE
  ),
  inserted AS (
    INSERT INTO "AppStreamActivity" ("id", "lastEventAt", "eventCount", "updatedAt")
    SELECT locked."id", locked."lastEventAt", locked."eventCount", locked."updatedAt"
    FROM locked
    ON CONFLICT ("id") DO NOTHING
    RETURNING "id"
  )
  SELECT count(*)::int AS "created" FROM inserted`;

export const recountConversationStateSql = (conversationId: string) => Prisma.sql`
  UPDATE "MemberAgentConversationState" AS state
  SET "eventCount" = (
        SELECT count(*)::int
        FROM "MemberAgentConversationEvent" AS event
        WHERE event."conversationId" = state."id" AND event."parentId" IS NULL
      ),
      "messageCount" = (
        SELECT count(*)::int
        FROM "MemberAgentConversationEvent" AS event
        WHERE event."conversationId" = state."id"
          AND event."parentId" IS NULL
          AND event."systemEventId" IS NULL
      ),
      "updatedAt" = (now() AT TIME ZONE 'UTC')
  WHERE state."id" = ${conversationId}`;

export interface AdjustPostCountsOptions {
  readonly postId: string;
  readonly commentDelta: number;
  readonly eventDelta: number;
  readonly appEventDelta?: number;
  readonly activityAt?: Date;
}

export const adjustPostCountsSql = ({
  postId,
  commentDelta,
  eventDelta,
  appEventDelta = 0,
  activityAt,
}: AdjustPostCountsOptions) => {
  const stamp = Prisma.sql`COALESCE(${activityAt ?? null}::timestamp(3), (now() AT TIME ZONE 'UTC'))`;
  const appEventStamp =
    appEventDelta > 0
      ? Prisma.sql`, "lastAppEventAt" = GREATEST("lastAppEventAt", ${stamp})`
      : Prisma.empty;

  return Prisma.sql`
  UPDATE "TeamMessageBoardPostCounts"
  SET "commentCount" = GREATEST(0, "commentCount" + ${commentDelta}::int),
      "eventCount" = GREATEST(0, "eventCount" + ${eventDelta}::int),
      "appEventCount" = GREATEST(0, "appEventCount" + ${appEventDelta}::int),
      "updatedAt" = GREATEST("updatedAt", ${stamp})${appEventStamp}
  WHERE "id" = ${postId}`;
};

export interface RecordAppStreamEventOptions {
  readonly appStreamId: string;
  readonly at: Date;
  readonly eventDelta?: number;
}

export const recordAppStreamEventSql = ({
  appStreamId,
  at,
  eventDelta = 1,
}: RecordAppStreamEventOptions) => Prisma.sql`
  UPDATE "AppStreamActivity"
  SET "eventCount" = "eventCount" + ${eventDelta}::int,
      "lastEventAt" = GREATEST("lastEventAt", ${at}::timestamp(3)),
      "updatedAt" = (now() AT TIME ZONE 'UTC')
  WHERE "id" = ${appStreamId}`;
