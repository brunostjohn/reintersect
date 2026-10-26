import type {
  ActivityBulkActionKind,
  ActivityRequestRecord,
  ActivityRow,
  ActivityUndo,
} from "@reintersect/effect/schema";
import type { SessionCtx } from "#helpers/index";
import type { ZeroActivity } from "#mutations/activityRow";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  ActivityUndoSchema,
  applyActivityControl,
  Cuid2Schema,
  deleteAllActivityRead,
  markAllActivityRead,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, HashMap, Option, Order, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import {
  activityRequestRecordsFor,
  deleteActivityRequestRecords,
  toActivity,
  upsertActivityRequestRecords,
  writeActivity,
} from "#mutations/activityRow";
import { lockActivityItemRow } from "#mutations/locking";

export const ActivityBulkArgsSchema = Schema.Struct({ id: Cuid2Schema });

interface BulkOutcome {
  readonly rows: ReadonlyArray<ActivityRow>;
  readonly records: ReadonlyArray<ActivityRequestRecord>;
  readonly undo: ReadonlyArray<ActivityUndo>;
  readonly affected: number;
  readonly skipped: number;
}

interface BulkActionRecord extends Pick<BulkOutcome, "undo" | "affected" | "skipped"> {
  readonly id: string;
  readonly kind: ActivityBulkActionKind;
  readonly at: number;
}

interface RecordBulkOptions {
  readonly ctx: SessionCtx;
  readonly id: string;
  readonly kind: ActivityBulkActionKind;
  readonly unread: boolean;
  readonly apply: (options: BulkApplyOptions) => BulkOutcome;
}

interface BulkApplyOptions {
  readonly rows: ReadonlyArray<ActivityRow>;
  readonly records: ReadonlyArray<ActivityRequestRecord>;
  readonly now: number;
}

const ActivityUndosSchema = Schema.Array(ActivityUndoSchema);

const lockInOrder = (ids: ReadonlyArray<string>) =>
  Effect.forEach(Array.sort(Array.dedupe(ids), Order.string), lockActivityItemRow, {
    discard: true,
  });

const loadVisible = Effect.fn("activity.bulk.loadVisible")(function* (
  ctx: SessionCtx,
  unread: boolean,
) {
  const tx = yield* TransactionService;

  const visible = builder.activityItem
    .where("memberId", "=", ctx.memberId)
    .where("deletedAt", "IS", null)
    .where("snoozedUntil", "IS", null)
    .where("snoozeUntilReply", "=", false)
    .where("unread", "=", unread);
  const candidates = yield* tx.run(visible);
  const ids = Array.map(candidates, ({ id }) => id);

  yield* lockInOrder(ids);

  const rows = Array.isEmptyReadonlyArray(ids) ? [] : yield* tx.run(visible.where("id", "IN", ids));

  return yield* Effect.forEach(rows, toActivity);
});

const writeRows = Effect.fn("activity.bulk.writeRows")(function* (
  activities: ReadonlyArray<ZeroActivity>,
  rows: ReadonlyArray<ActivityRow>,
) {
  const byId = HashMap.fromIterable(
    Array.map(activities, (activity) => [activity.row.id, activity] as const),
  );

  yield* Effect.forEach(
    rows,
    (row) =>
      Effect.transposeMapOption(HashMap.get(byId, row.id), (activity) =>
        writeActivity({ ...activity, row }),
      ),
    { discard: true },
  );
});

const replaceBulkAction = Effect.fn("activity.bulk.replace")(function* (
  ctx: SessionCtx,
  action: BulkActionRecord,
) {
  const tx = yield* TransactionService;

  yield* tx.mutate.activityBulkAction.upsert({
    memberId: ctx.memberId,
    id: action.id,
    kind: action.kind,
    at: action.at,
    affected: action.affected,
    skipped: action.skipped,
    undo: [...action.undo],
    undoneAt: null,
    createdAt: action.at,
    updatedAt: action.at,
  });
});

const recordBulk = Effect.fn("activity.bulk.record")(function* ({
  ctx,
  id,
  kind,
  unread,
  apply,
}: RecordBulkOptions) {
  const now = yield* Clock.currentTimeMillis;
  const activities = yield* loadVisible(ctx, unread);

  const rows = Array.map(activities, ({ row }) => row);
  const records = yield* activityRequestRecordsFor(
    ctx.memberId,
    Array.flatMap(rows, ({ openRequests }) => Array.map(openRequests, ({ identity }) => identity)),
  );
  const outcome = apply({ rows, records, now });

  const changed = outcome.affected > 0 || outcome.skipped > 0;

  yield* writeRows(activities, outcome.rows);
  yield* upsertActivityRequestRecords(outcome.records);
  yield* replaceBulkAction(ctx, { id, kind, at: now, ...outcome }).pipe(Effect.when(() => changed));

  return { affected: outcome.affected, skipped: outcome.skipped, changed };
});

interface UndoOneOptions {
  readonly ctx: SessionCtx;
  readonly undo: ActivityUndo;
  readonly now: number;
}

const undoOne = Effect.fn("activity.bulk.undoOne")(function* ({ ctx, undo, now }: UndoOneOptions) {
  const tx = yield* TransactionService;

  const zeroRow = yield* tx.run(
    builder.activityItem.where("id", "=", undo.rowId).where("memberId", "=", ctx.memberId).one(),
  );
  if (zeroRow === undefined) return false;

  const activity = yield* toActivity(zeroRow);
  const records =
    undo._tag === "delete"
      ? yield* activityRequestRecordsFor(
          ctx.memberId,
          Array.map(undo.openRequests, ({ identity }) => identity),
        )
      : [];
  const transition = applyActivityControl({
    control: { _tag: "undo", undo },
    row: activity.row,
    records,
    now,
  });

  yield* Effect.transposeMapOption(transition.row, (row) => writeActivity({ ...activity, row }));
  yield* deleteActivityRequestRecords(ctx.memberId, transition.removedRecordIdentities);

  return true;
});

export const activityBulkClientMutators = {
  markAllRead: defineEffectMutator(
    ActivityBulkArgsSchema,
    Effect.fn("activity.markAllRead.client")(function* ({ args: { id }, ctx }) {
      return yield* recordBulk({
        ctx,
        id,
        kind: "markAllRead",
        unread: true,
        apply: ({ rows, now }) => ({ ...markAllActivityRead({ rows, now }), skipped: 0 }),
      });
    }),
  ),
  deleteAllRead: defineEffectMutator(
    ActivityBulkArgsSchema,
    Effect.fn("activity.deleteAllRead.client")(function* ({ args: { id }, ctx }) {
      return yield* recordBulk({
        ctx,
        id,
        kind: "deleteAllRead",
        unread: false,
        apply: (options) => deleteAllActivityRead(options),
      });
    }),
  ),
  undoBulk: defineEffectMutator(
    ActivityBulkArgsSchema,
    Effect.fn("activity.undoBulk.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;

      const now = yield* Clock.currentTimeMillis;
      const action = yield* tx.run(
        builder.activityBulkAction.where("id", "=", id).where("memberId", "=", ctx.memberId).one(),
      );
      if (action === undefined || action.undoneAt !== null) return Option.none();

      const undos = yield* Schema.decodeUnknown(ActivityUndosSchema)(action.undo).pipe(
        Effect.orDie,
      );

      yield* lockInOrder(Array.map(undos, ({ rowId }) => rowId));

      const restored = yield* Effect.forEach(undos, (undo) => undoOne({ ctx, undo, now }));
      yield* tx.mutate.activityBulkAction.update({
        memberId: ctx.memberId,
        undoneAt: now,
        updatedAt: now,
      });

      return Option.some({ kind: action.kind, restored: Array.filter(restored, Boolean).length });
    }),
  ),
};
