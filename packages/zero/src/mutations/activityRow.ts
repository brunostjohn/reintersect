import type {
  ActivityPlacement,
  ActivityReason,
  ActivityRequestRecord,
  ActivityRow,
  ActivitySubjectKind,
} from "@reintersect/effect/schema";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  ActivityDeleteUndoSchema,
  ActivityOpenRequestsSchema,
  ActivityReasonEntriesSchema,
  legacyActivityColumns,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { lockActivityItemRow } from "#mutations/locking";

export interface ActivityZeroRow {
  readonly id: string;
  readonly memberId: string;
  readonly subjectKind: ActivitySubjectKind;
  readonly subjectId: string;
  readonly tier: ActivityPlacement["tier"];
  readonly reason: ActivityReason;
  readonly reasonActorId?: string | null | undefined;
  readonly reasonAt: number;
  readonly primaryVerb?: ActivityPlacement["primaryVerb"] | undefined;
  readonly target?: string | null | undefined;
  readonly urgency: number;
  readonly reasons: unknown;
  readonly openRequests: unknown;
  readonly hasOpenRequest: boolean;
  readonly lastStreamKey?: string | null | undefined;
  readonly lastEventAt: number;
  readonly readThroughKey?: string | null | undefined;
  readonly readAt?: number | null | undefined;
  readonly unread: boolean;
  readonly manualUnread: boolean;
  readonly lastRepliedKey?: string | null | undefined;
  readonly snoozedUntil?: number | null | undefined;
  readonly snoozeUntilReply: boolean;
  readonly snoozedReason?: ActivityReason | null | undefined;
  readonly deletedAt?: number | null | undefined;
  readonly deletedThroughKey?: string | null | undefined;
  readonly deleteUndo?: unknown;
  readonly unavailableAt?: number | null | undefined;
  readonly summaryRevision: number;
  readonly summaryGenerationCount: number;
  readonly lastSummaryAt?: number | null | undefined;
}

export interface ZeroActivity {
  readonly row: ActivityRow;
  readonly placement: ActivityPlacement;
  readonly snoozedReason: ActivityReason | null;
}

export const toActivity = Effect.fn("activity.zero.toActivity")(function* (
  zeroRow: ActivityZeroRow,
) {
  const reasons = yield* Schema.decodeUnknown(ActivityReasonEntriesSchema)(zeroRow.reasons).pipe(
    Effect.orDie,
  );
  const openRequests = yield* Schema.decodeUnknown(ActivityOpenRequestsSchema)(
    zeroRow.openRequests,
  ).pipe(Effect.orDie);
  const deleteUndo = yield* Schema.decodeUnknown(Schema.NullOr(ActivityDeleteUndoSchema))(
    zeroRow.deleteUndo ?? null,
  ).pipe(Effect.orDie);

  return {
    row: {
      id: zeroRow.id,
      memberId: zeroRow.memberId,
      subject: { kind: zeroRow.subjectKind, id: zeroRow.subjectId },
      reasons,
      openRequests,
      hasOpenRequest: zeroRow.hasOpenRequest,
      lastStreamKey: zeroRow.lastStreamKey ?? null,
      lastEventAt: zeroRow.lastEventAt,
      readThroughKey: zeroRow.readThroughKey ?? null,
      readAt: zeroRow.readAt ?? null,
      unread: zeroRow.unread,
      manualUnread: zeroRow.manualUnread,
      lastRepliedKey: zeroRow.lastRepliedKey ?? null,
      snoozedUntil: zeroRow.snoozedUntil ?? null,
      snoozeUntilReply: zeroRow.snoozeUntilReply,
      deletedAt: zeroRow.deletedAt ?? null,
      deletedThroughKey: zeroRow.deletedThroughKey ?? null,
      deleteUndo,
      unavailableAt: zeroRow.unavailableAt ?? null,
      summaryRevision: zeroRow.summaryRevision,
      summaryGenerationCount: zeroRow.summaryGenerationCount,
      lastSummaryAt: zeroRow.lastSummaryAt ?? null,
    },
    placement: {
      tier: zeroRow.tier,
      reason: zeroRow.reason,
      reasonActorId: zeroRow.reasonActorId ?? null,
      reasonAt: zeroRow.reasonAt,
      primaryVerb: zeroRow.primaryVerb ?? null,
      target: zeroRow.target ?? null,
      urgency: zeroRow.urgency,
    },
    snoozedReason: zeroRow.snoozedReason ?? null,
  } satisfies ZeroActivity;
});

const knownActorId = Effect.fn("activity.zero.knownActor")(function* (
  actorId: string | null,
  previous: string | null,
) {
  const tx = yield* TransactionService;

  if (actorId === null || actorId === previous) return actorId;

  const member = yield* tx.run(builder.member.where("id", "=", actorId).one());

  return member === undefined ? null : actorId;
});

export const writeActivity = Effect.fn("activity.zero.write")(function* (activity: ZeroActivity) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;
  const { row } = activity;
  const legacy = legacyActivityColumns({
    row,
    placement: activity.placement,
    now,
  });
  const reasonActorId = yield* knownActorId(legacy.reasonActorId, activity.placement.reasonActorId);

  yield* tx.mutate.activityItem.update({
    id: row.id,
    tier: legacy.tier,
    reason: legacy.reason,
    reasonActorId,
    reasonAt: legacy.reasonAt,
    primaryVerb: legacy.primaryVerb,
    target: legacy.target,
    urgency: legacy.urgency,
    reasons: [...row.reasons],
    sourceKeys: [...legacy.sourceKeys],
    state: legacy.state,
    snoozedUntil: row.snoozedUntil,
    snoozeUntilReply: legacy.snoozeUntilReply,
    snoozedReason: legacy.state === "snoozed" ? activity.snoozedReason : null,
    seenAt: legacy.seenAt,
    doneAt: legacy.doneAt,
    newCount: legacy.newCount,
    unread: row.unread,
    hasOpenRequest: row.hasOpenRequest,
    lastStreamKey: row.lastStreamKey,
    readThroughKey: row.readThroughKey,
    readAt: row.readAt,
    manualUnread: row.manualUnread,
    lastRepliedKey: row.lastRepliedKey,
    openRequests: [...row.openRequests],
    deletedAt: row.deletedAt,
    deletedThroughKey: row.deletedThroughKey,
    deleteUndo: row.deleteUndo,
    unavailableAt: row.unavailableAt,
    summaryRevision: row.summaryRevision,
    summaryGenerationCount: row.summaryGenerationCount,
    lastSummaryAt: row.lastSummaryAt,
    updatedAt: now,
  });
});

export const writeActivityIfChanged = Effect.fn("activity.zero.writeIfChanged")(function* (
  previous: ZeroActivity,
  next: ZeroActivity,
) {
  if (JSON.stringify(previous.row) === JSON.stringify(next.row)) return;

  yield* writeActivity(next);
});

export const upsertActivityRequestRecords = Effect.fn("activity.zero.upsertRecords")(function* (
  records: ReadonlyArray<ActivityRequestRecord>,
) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;

  yield* Effect.forEach(
    records,
    (record) =>
      tx.mutate.activityRequestRecord.upsert({ ...record, createdAt: now, updatedAt: now }),
    { discard: true },
  );
});

export const deleteActivityRequestRecords = Effect.fn("activity.zero.deleteRecords")(function* (
  memberId: string,
  requestIdentities: ReadonlyArray<string>,
) {
  const tx = yield* TransactionService;

  yield* Effect.forEach(
    requestIdentities,
    (requestIdentity) => tx.mutate.activityRequestRecord.delete({ memberId, requestIdentity }),
    { discard: true },
  );
});

export const activityRequestRecordsFor = Effect.fn("activity.zero.recordsFor")(function* (
  memberId: string,
  requestIdentities: ReadonlyArray<string>,
) {
  const tx = yield* TransactionService;

  if (Array.isEmptyReadonlyArray(requestIdentities)) return [];

  const rows = yield* tx.run(
    builder.activityRequestRecord
      .where("memberId", "=", memberId)
      .where("requestIdentity", "IN", [...requestIdentities]),
  );

  return Array.map(
    rows,
    (record): ActivityRequestRecord => ({
      memberId: record.memberId,
      requestIdentity: record.requestIdentity,
      kind: record.kind,
      at: record.at,
    }),
  );
});

export const loadActivityBySubject = Effect.fn("activity.zero.loadBySubject")(function* (
  memberId: string,
  subjectKey: string,
) {
  const tx = yield* TransactionService;

  const query = builder.activityItem
    .where("memberId", "=", memberId)
    .where("subjectKey", "=", subjectKey)
    .one();
  const found = yield* tx.run(query);

  if (found === undefined) return Option.none();

  yield* lockActivityItemRow(found.id);

  return yield* Effect.transposeMapOption(Option.fromNullable(yield* tx.run(query)), toActivity);
});
