import { createId } from "@paralleldrive/cuid2";
import { ServerDbTransaction } from "@reintersect/zero/server";
import { Effect } from "effect";

const PROMISE_EVENT_COLUMNS = `
  "id", "promiseId", "organizationId", "source", "teamId", "kind", "actorId", "byReintersect",
  "via", "fromStatus", "toStatus", "sourceKey", "lineMessageId", "ownerMemberId",
  "counterpartMemberIds", "text", "dueAt", "closedEvidenceSource", "closedEvidenceMessageId",
  "closedKind", "createdAt"
`;

const PROMISE_SCOPE = `
  promise."source", promise."teamId"
`;

const PROMISE_LINE = `
  promise."sourceKey", COALESCE(promise."dmMessageId", promise."chatMessageId"),
  promise."ownerMemberId",
  COALESCE(
    (
      SELECT array_agg(counterpart."memberId" ORDER BY counterpart."memberId")
      FROM "MemberPromiseCounterpart" AS counterpart
      WHERE counterpart."promiseId" = promise."id"
    ),
    ARRAY[]::TEXT[]
  ),
  promise."text", promise."dueAt", promise."closedEvidenceSource",
  promise."closedEvidenceMessageId", promise."closedKind", (now() AT TIME ZONE 'UTC')
`;

const RECORD_PROMISE_EVENT_SQL = `
  INSERT INTO "MemberPromiseEvent" (${PROMISE_EVENT_COLUMNS})
  SELECT
    $1::text, promise."id", promise."organizationId", ${PROMISE_SCOPE},
    $3::"MemberPromiseEventKind", $4::text, false, $5::text, promise."status",
    $6::"MemberPromiseStatus",
    ${PROMISE_LINE}
  FROM "MemberPromise" AS promise
  WHERE promise."id" = $2::text
    AND promise."status"::text IN (SELECT jsonb_array_elements_text($7::jsonb))
`;

const RECORD_LINE_DELETED_SQL = `
  INSERT INTO "MemberPromiseEvent" (${PROMISE_EVENT_COLUMNS})
  SELECT
    'lineDeleted_' || promise."id", promise."id", promise."organizationId", ${PROMISE_SCOPE},
    'lineDeleted'::"MemberPromiseEventKind", $2::text, false, 'message_deleted', promise."status",
    NULL::"MemberPromiseStatus", ${PROMISE_LINE}
  FROM "MemberPromise" AS promise
  WHERE promise."dmMessageId" = $1::text
  ON CONFLICT ("id") DO NOTHING
`;

const RECORD_DM_TOMBSTONE_SQL = `
  INSERT INTO "StructuringTombstone" (
    "id", "organizationId", "teamId", "kind", "entityId", "deletedAt"
  )
  SELECT $1::text, $2::text, NULL, 'dmMessage'::"StructuringTombstoneKind", message."id",
    (now() AT TIME ZONE 'UTC')
  FROM "MemberChatMessage" AS message
  WHERE message."id" = $3::text
  ON CONFLICT ("kind", "entityId") DO NOTHING
`;

const RECORD_DISMISSED_AGREED_SQL = `
  INSERT INTO "DmPairStateRun" (
    "id", "organizationId", "memberAId", "memberBId", "revision", "source", "actorMemberId",
    "waitingOnMemberIds", "waitingEvidenceMessageIds", "waitingSince", "agreedMessageId",
    "agreedStatement", "agreedEvidenceMessageIds", "agreedAt", "agreedClearedAt",
    "settledAskAt", "settledHeardThroughAt", "structuredAt", "createdAt"
  )
  SELECT
    $1::text, state."organizationId", state."memberAId", state."memberBId", state."revision",
    'person'::"ConversationChangeSource", $2::text, state."waitingOnMemberIds",
    state."waitingEvidenceMessageIds", state."waitingSince", state."agreedMessageId",
    state."agreedStatement", state."agreedEvidenceMessageIds", state."agreedAt",
    state."agreedClearedAt", state."settledAskAt", state."settledHeardThroughAt",
    state."structuredAt", (now() AT TIME ZONE 'UTC')
  FROM "DmPairState" AS state
  WHERE state."memberAId" = $3::text
    AND state."memberBId" = $4::text
    AND state."organizationId" = $5::text
`;

type PersonPromiseEvent = "done" | "dropped" | "reopened";

export interface RecordPromiseEventOptions {
  readonly promiseId: string;
  readonly kind: PersonPromiseEvent;
  readonly actorId: string;
  readonly via: string | null;
  readonly toStatus: "open" | "done" | "dropped";
  readonly fromStatuses: ReadonlyArray<"open" | "done" | "dropped">;
}

export const recordPromiseEvent = Effect.fn("dmExtras.history.promiseEvent")(function* ({
  promiseId,
  kind,
  actorId,
  via,
  toStatus,
  fromStatuses,
}: RecordPromiseEventOptions) {
  const db = yield* ServerDbTransaction;

  yield* db.query(RECORD_PROMISE_EVENT_SQL, [
    createId(),
    promiseId,
    kind,
    actorId,
    via,
    toStatus,
    JSON.stringify(fromStatuses),
  ]);
});

export interface DirectMessageDeletedOptions {
  readonly messageId: string;
  readonly organizationId: string;
  readonly actorId: string;
}

export const recordDirectMessageDeleted = Effect.fn("dmExtras.history.messageDeleted")(function* ({
  messageId,
  organizationId,
  actorId,
}: DirectMessageDeletedOptions) {
  const db = yield* ServerDbTransaction;

  yield* db.query(RECORD_LINE_DELETED_SQL, [messageId, actorId]);
  yield* db.query(RECORD_DM_TOMBSTONE_SQL, [createId(), organizationId, messageId]);
});

export interface DismissedAgreedOptions {
  readonly memberAId: string;
  readonly memberBId: string;
  readonly organizationId: string;
  readonly actorId: string;
}

export const recordDismissedAgreed = Effect.fn("dmExtras.history.dismissedAgreed")(function* ({
  memberAId,
  memberBId,
  organizationId,
  actorId,
}: DismissedAgreedOptions) {
  const db = yield* ServerDbTransaction;

  yield* db.query(RECORD_DISMISSED_AGREED_SQL, [
    createId(),
    actorId,
    memberAId,
    memberBId,
    organizationId,
  ]);
});
