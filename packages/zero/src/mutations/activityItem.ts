import type { SessionCtx } from "#helpers/index";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  ACTIVITY_SNOOZE_MAX_MS,
  ActivityDoneViaSchema,
  ActivitySnoozePresetSchema,
  type ActivitySubjectRef,
  applyActivityControl,
  isFutureWithin,
  NotificationKeys,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { applyActivityActs } from "#mutations/activityActs";
import {
  activityRequestRecordsFor,
  deleteActivityRequestRecords,
  toActivity,
  upsertActivityRequestRecords,
  writeActivity,
} from "#mutations/activityRow";
import { lockActivityItemRow } from "#mutations/locking";

export class ActivitySnoozeInvalidError extends Schema.TaggedError<ActivitySnoozeInvalidError>()(
  "ActivitySnoozeInvalidError",
  { id: Schema.String, message: Schema.String },
) {}

export const ActivityItemArgsSchema = Schema.Struct({ id: Schema.String });

export const ActivityDoneArgsSchema = Schema.Struct({
  id: Schema.String,
  via: ActivityDoneViaSchema,
});

export const ActivitySnoozeArgsSchema = Schema.Struct({
  id: Schema.String,
  preset: Schema.NullOr(ActivitySnoozePresetSchema),
  until: Schema.NullOr(Schema.Number),
});

const loadMyActivity = Effect.fn("activity.loadMyActivity")(function* (
  ctx: SessionCtx,
  id: string,
) {
  const tx = yield* TransactionService;

  const query = builder.activityItem
    .where("id", "=", id)
    .where("memberId", "=", ctx.memberId)
    .one();

  yield* tx.run(query).pipe(Effect.andThen(Option.fromNullable));
  yield* lockActivityItemRow(id);

  return yield* toActivity(yield* tx.run(query).pipe(Effect.andThen(Option.fromNullable)));
});

const deleteMyActivity = Effect.fn("activity.deleteMine")(function* (ctx: SessionCtx, id: string) {
  const now = yield* Clock.currentTimeMillis;
  const activity = yield* loadMyActivity(ctx, id);

  if (activity.row.deletedAt !== null) return { activity, removed: false };

  const records = yield* activityRequestRecordsFor(
    ctx.memberId,
    Array.map(activity.row.openRequests, ({ identity }) => identity),
  );
  const transition = applyActivityControl({
    control: { _tag: "delete" },
    row: activity.row,
    records,
    now,
  });

  yield* Effect.transposeMapOption(transition.row, (row) =>
    writeActivity({
      ...activity,
      row: { ...row, snoozedUntil: null, snoozeUntilReply: false },
      snoozedReason: null,
    }),
  );
  yield* upsertActivityRequestRecords(transition.records);

  return { activity, removed: true };
});

const openMyActivity = Effect.fn("activity.openMine")(function* (ctx: SessionCtx, id: string) {
  const now = yield* Clock.currentTimeMillis;
  const activity = yield* loadMyActivity(ctx, id);

  const opened = activity.row.unread && activity.row.deletedAt === null;
  const transition = applyActivityControl({
    control: { _tag: "open" },
    row: activity.row,
    records: [],
    now,
  });

  yield* Effect.transposeMapOption(transition.row, (row) =>
    writeActivity({ ...activity, row }),
  ).pipe(Effect.when(() => opened));

  return { activity, opened };
});

export const activityItemClientMutators = {
  done: defineEffectMutator(
    ActivityDoneArgsSchema,
    Effect.fn("activity.done.client")(function* ({ args: { id }, ctx }) {
      const { activity } = yield* deleteMyActivity(ctx, id);

      return { reason: activity.placement.reason };
    }),
  ),
  remove: defineEffectMutator(
    ActivityItemArgsSchema,
    Effect.fn("activity.remove.client")(function* ({ args: { id }, ctx }) {
      return yield* deleteMyActivity(ctx, id);
    }),
  ),
  undone: defineEffectMutator(
    ActivityItemArgsSchema,
    Effect.fn("activity.undone.client")(function* ({ args: { id }, ctx }) {
      const now = yield* Clock.currentTimeMillis;
      const activity = yield* loadMyActivity(ctx, id);
      const { deleteUndo } = activity.row;

      if (deleteUndo === null) return;

      const records = yield* activityRequestRecordsFor(
        ctx.memberId,
        Array.map(deleteUndo.openRequests, ({ identity }) => identity),
      );
      const undone = applyActivityControl({
        control: { _tag: "undo", undo: { _tag: "delete", rowId: id, ...deleteUndo } },
        row: activity.row,
        records,
        now,
      });

      yield* Effect.transposeMapOption(undone.row, (row) => writeActivity({ ...activity, row }));
      yield* deleteActivityRequestRecords(ctx.memberId, undone.removedRecordIdentities);
    }),
  ),
  snooze: defineEffectMutator(
    ActivitySnoozeArgsSchema,
    Effect.fn("activity.snooze.client")(function* ({ args: { id, preset, until }, ctx }) {
      const now = yield* Clock.currentTimeMillis;
      const activity = yield* loadMyActivity(ctx, id);

      const untilReply = preset === "untilReply";
      const valid = untilReply
        ? until === null
        : until !== null && isFutureWithin({ until, now, max: ACTIVITY_SNOOZE_MAX_MS });
      if (!valid) {
        return yield* new ActivitySnoozeInvalidError({
          id,
          message: "The snooze time must be in the next 30 days",
        });
      }

      yield* writeActivity({
        ...activity,
        row: { ...activity.row, snoozedUntil: until, snoozeUntilReply: untilReply },
        snoozedReason: activity.placement.reason,
      });
    }),
  ),
  unsnooze: defineEffectMutator(
    ActivityItemArgsSchema,
    Effect.fn("activity.unsnooze.client")(function* ({ args: { id }, ctx }) {
      const activity = yield* loadMyActivity(ctx, id);

      yield* writeActivity({
        ...activity,
        row: { ...activity.row, snoozedUntil: null, snoozeUntilReply: false },
        snoozedReason: null,
      });
    }),
  ),
  markSeen: defineEffectMutator(
    ActivityItemArgsSchema,
    Effect.fn("activity.markSeen.client")(function* ({ args: { id }, ctx }) {
      yield* openMyActivity(ctx, id);
    }),
  ),
  open: defineEffectMutator(
    ActivityItemArgsSchema,
    Effect.fn("activity.open.client")(function* ({ args: { id }, ctx }) {
      return yield* openMyActivity(ctx, id);
    }),
  ),
  markUnread: defineEffectMutator(
    ActivityItemArgsSchema,
    Effect.fn("activity.markUnread.client")(function* ({ args: { id }, ctx }) {
      const now = yield* Clock.currentTimeMillis;
      const activity = yield* loadMyActivity(ctx, id);

      const changed = activity.row.deletedAt === null && !activity.row.manualUnread;
      const transition = applyActivityControl({
        control: { _tag: "markUnread" },
        row: activity.row,
        records: [],
        now,
      });

      yield* Effect.transposeMapOption(transition.row, (row) =>
        writeActivity({ ...activity, row }),
      ).pipe(Effect.when(() => changed));

      return { activity, changed };
    }),
  ),
};

const POST_READ_KEY_PREFIX = NotificationKeys.post("");

const AGENT_CHAT_READ_KEY_PREFIX = NotificationKeys.agentConversation("");

const STORY_READ_KEY_PREFIX = NotificationKeys.story("");

const subjectIdAfter = (readKey: string, prefix: string) =>
  pipe(
    Option.liftPredicate(readKey, (key) => key.startsWith(prefix)),
    Option.map((key) => key.slice(prefix.length)),
    Option.filter((id) => id.length > 0 && !id.includes(":")),
  );

const subjectOpenedBy = (readKey: string) =>
  Option.firstSomeOf([
    Option.map(
      subjectIdAfter(readKey, POST_READ_KEY_PREFIX),
      (id): ActivitySubjectRef => ({
        kind: "conversation",
        id,
      }),
    ),
    Option.map(
      subjectIdAfter(readKey, AGENT_CHAT_READ_KEY_PREFIX),
      (id): ActivitySubjectRef => ({
        kind: "agentChat",
        id,
      }),
    ),
    Option.map(
      subjectIdAfter(readKey, STORY_READ_KEY_PREFIX),
      (id): ActivitySubjectRef => ({
        kind: "story",
        id,
      }),
    ),
  ]);

export interface ReadActivityForReadKeyOptions {
  readonly memberId: string;
  readonly readKey: string;
}

export const readActivityForReadKey = Effect.fn("activity.readForReadKey")(function* ({
  memberId,
  readKey,
}: ReadActivityForReadKeyOptions) {
  const subject = subjectOpenedBy(readKey);
  if (Option.isNone(subject)) return;

  yield* applyActivityActs([
    {
      _tag: "readThrough",
      memberId,
      subject: subject.value,
      position: null,
      at: yield* Clock.currentTimeMillis,
    },
  ]);
});
