import type { Prisma } from "@reintersect/database/generatedClient";
import type { AdjustPostCountsOptions, RecordAppStreamEventOptions } from "#turnState/prisma";
import { PrismaService } from "@reintersect/database/effect";
import { Array, Effect, Schema } from "effect";
import {
  adjustPostCountsSql,
  CreatedRowsSchema,
  ensureAppStreamActivitySql,
  ensureConversationStateSql,
  ensurePostCountsSql,
  recordAppStreamEventSql,
  recountConversationStateSql,
} from "#turnState/prisma";

export {
  adjustTeamHeadCounters,
  advanceReadState,
  advanceTeamHead,
  ensureMemberPresence,
  ensureMemberPresenceMany,
  ensureTeamHead,
  ensureTeamHeadMany,
  ensureTeamMemberReadState,
  ensureTeamMemberReadStateMany,
  type UpdateMemberPresenceManyOptions,
  type UpdateTeamHeadOptions,
  type UpdateTeamMemberReadStateManyOptions,
  updateMemberPresenceMany,
  updateTeamHead,
  updateTeamMemberReadStateMany,
} from "#turnState/circleState";
export {
  type AdjustTeamHeadCountersOptions,
  type AdvanceReadStateOptions,
  type AdvanceTeamHeadOptions,
  adjustTeamHeadCountersSql,
  advanceReadStateSql,
  advanceTeamHeadSql,
  chatReadThroughWhere,
  ensureMemberPresenceSql,
  ensureTeamHeadSql,
  ensureTeamMemberReadStateSql,
  type MemberPresence,
  type MemberPresenceRow,
  memberPresence,
  memberPresenceSelect,
  presenceOverrideWhere,
  type TeamHead,
  type TeamHeadRow,
  type TeamMemberReadState,
  type TeamMemberReadStateRow,
  teamHead,
  teamHeadSelect,
  teamMemberReadState,
  teamMemberReadStateSelect,
} from "#turnState/circleStatePrisma";
export {
  type AdjustPostCountsOptions,
  type AppStreamActivity,
  type AppStreamActivityRow,
  appStreamActivity,
  appStreamActivitySelect,
  type ConversationTurnState,
  type ConversationTurnStateRow,
  conversationTurnState,
  conversationTurnStateSelect,
  ensureAppStreamActivitySql,
  ensureConversationStateSql,
  ensurePostCountsSql,
  liveGenerationStateWhere,
  type PostCounts,
  type PostCountsRow,
  postCounts,
  postCountsSelect,
  type RecordAppStreamEventOptions,
} from "#turnState/prisma";

export const ensureConversationStateMany = Effect.fn("turnState.ensureConversationStateMany")(
  function* (conversationIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    if (Array.isEmptyReadonlyArray(conversationIds)) return 0;

    const rows = yield* db.$queryRaw(ensureConversationStateSql(conversationIds));

    return Schema.decodeUnknownSync(CreatedRowsSchema)(rows)[0].created;
  },
);

export const ensureConversationState = Effect.fn("turnState.ensureConversationState")(function* (
  conversationId: string,
) {
  const created = yield* ensureConversationStateMany([conversationId]);

  return created > 0;
});

export const ensurePostCountsMany = Effect.fn("turnState.ensurePostCountsMany")(function* (
  postIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(postIds)) return 0;

  const rows = yield* db.$queryRaw(ensurePostCountsSql(postIds));

  return Schema.decodeUnknownSync(CreatedRowsSchema)(rows)[0].created;
});

export const ensurePostCounts = Effect.fn("turnState.ensurePostCounts")(function* (postId: string) {
  const created = yield* ensurePostCountsMany([postId]);

  return created > 0;
});

export interface UpdateConversationStateOptions {
  readonly conversationId: string;
  readonly where?: Omit<Prisma.MemberAgentConversationStateWhereInput, "id">;
  readonly data: Omit<
    Prisma.MemberAgentConversationStateUncheckedUpdateManyInput,
    "id" | "updatedAt"
  >;
}

export const updateConversationState = Effect.fn("turnState.updateConversationState")(function* ({
  conversationId,
  where,
  data,
}: UpdateConversationStateOptions) {
  const db = yield* PrismaService;

  yield* ensureConversationState(conversationId);

  const updated = yield* db.memberAgentConversationState.updateMany({
    where: { ...where, id: conversationId },
    data,
  });

  return updated.count;
});

export const recountConversationState = Effect.fn("turnState.recountConversationState")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  yield* ensureConversationState(conversationId);
  yield* db.$executeRaw(recountConversationStateSql(conversationId));
});

export const adjustPostCounts = Effect.fn("turnState.adjustPostCounts")(function* (
  options: AdjustPostCountsOptions,
) {
  const db = yield* PrismaService;

  yield* ensurePostCounts(options.postId);
  yield* db.$executeRaw(adjustPostCountsSql(options));
});

export const ensureAppStreamActivityMany = Effect.fn("turnState.ensureAppStreamActivityMany")(
  function* (appStreamIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    if (Array.isEmptyReadonlyArray(appStreamIds)) return 0;

    const rows = yield* db.$queryRaw(ensureAppStreamActivitySql(appStreamIds));

    return Schema.decodeUnknownSync(CreatedRowsSchema)(rows)[0].created;
  },
);

export const ensureAppStreamActivity = Effect.fn("turnState.ensureAppStreamActivity")(function* (
  appStreamId: string,
) {
  const created = yield* ensureAppStreamActivityMany([appStreamId]);

  return created > 0;
});

export const recordAppStreamEvent = Effect.fn("turnState.recordAppStreamEvent")(function* (
  options: RecordAppStreamEventOptions,
) {
  const db = yield* PrismaService;

  yield* ensureAppStreamActivity(options.appStreamId);
  yield* db.$executeRaw(recordAppStreamEventSql(options));
});
