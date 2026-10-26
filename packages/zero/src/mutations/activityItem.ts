import type { SessionCtx } from "#helpers/index";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  ACTIVITY_SNOOZE_MAX_MS,
  type ActivityAct,
  ActivityDoneViaSchema,
  ActivitySnoozePresetSchema,
  activitySubjectKey,
  applyActivityControl,
  isFutureWithin,
  NotificationKeys,
  settleLegacyActivityAct,
  undoLegacyActivityDone,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import {
  deleteActivityRequestRecords,
  dismissedActivityRecords,
  loadActivityBySubject,
  toActivity,
  upsertActivityRequestRecords,
  writeActivity,
  writeActivityIfChanged,
} from "#mutations/activityRow";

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

  const zeroRow = yield* tx
    .run(builder.activityItem.where("id", "=", id).where("memberId", "=", ctx.memberId).one())
    .pipe(Effect.andThen(Option.fromNullable));

  return yield* toActivity(zeroRow);
});

export interface ClearActivityItemOnActOptions {
  readonly memberId: string;
  readonly subjectKey: string;
  readonly act: ActivityAct;
}

export const clearActivityItemOnAct = Effect.fn("activity.clearItemOnAct")(function* ({
  memberId,
  subjectKey,
  act,
}: ClearActivityItemOnActOptions) {
  const now = yield* Clock.currentTimeMillis;
  const activity = yield* loadActivityBySubject(memberId, subjectKey);

  yield* Effect.transposeMapOption(
    Option.filter(activity, ({ row }) => row.deletedAt === null),
    (current) =>
      writeActivityIfChanged(current, {
        ...current,
        row: settleLegacyActivityAct({ row: current.row, act, now }),
      }),
  );
});

export const activityItemClientMutators = {
  done: defineEffectMutator(
    ActivityDoneArgsSchema,
    Effect.fn("activity.done.client")(function* ({ args: { id }, ctx }) {
      const now = yield* Clock.currentTimeMillis;
      const activity = yield* loadMyActivity(ctx, id);

      const transition = applyActivityControl({
        control: { _tag: "delete" },
        row: activity.row,
        records: [],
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

      return { reason: activity.placement.reason };
    }),
  ),
  undone: defineEffectMutator(
    ActivityItemArgsSchema,
    Effect.fn("activity.undone.client")(function* ({ args: { id }, ctx }) {
      const activity = yield* loadMyActivity(ctx, id);

      if (activity.row.deletedAt === null) return;

      const records = yield* dismissedActivityRecords(ctx.memberId, activity.row.deletedAt);
      const undone = undoLegacyActivityDone({ row: activity.row, records });

      yield* writeActivity({ ...activity, row: undone.row });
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
      const now = yield* Clock.currentTimeMillis;
      const activity = yield* loadMyActivity(ctx, id);

      if (!activity.row.unread || activity.row.deletedAt !== null) return;

      const transition = applyActivityControl({
        control: { _tag: "open" },
        row: activity.row,
        records: [],
        now,
      });

      yield* Effect.transposeMapOption(transition.row, (row) =>
        writeActivity({ ...activity, row }),
      );
    }),
  ),
};

export interface ClearActivityOnChatReplyOptions {
  readonly memberId: string;
  readonly postId: string | null | undefined;
  readonly replyToMessageId: string | null | undefined;
}

export const clearActivityOnChatReply = Effect.fn("activity.clearOnChatReply")(function* ({
  memberId,
  postId,
  replyToMessageId,
}: ClearActivityOnChatReplyOptions) {
  const tx = yield* TransactionService;

  const target = yield* Effect.transposeMapOption(Option.fromNullable(replyToMessageId), (id) =>
    tx.run(builder.teamMessageBoardPostComment.where("id", "=", id).one()),
  );
  const replied = Option.flatMap(target, Option.fromNullable);
  const conversationIds = Array.dedupe([
    ...Option.toArray(Option.fromNullable(postId)),
    ...Option.toArray(Option.flatMapNullable(replied, (message) => message.postId)),
  ]);
  const filedMessageItems = yield* Effect.forEach(conversationIds, (id) =>
    tx.run(
      builder.activityItem
        .where("memberId", "=", memberId)
        .where("subjectKind", "=", "chatMessage")
        .whereExists("message", (message) => message.where("postId", "=", id)),
    ),
  );
  const subjectKeys = Array.dedupe([
    ...Array.map(conversationIds, (id) => activitySubjectKey("conversation", id)),
    ...Array.map(Array.flatten(filedMessageItems), ({ subjectKey }) => subjectKey),
    ...Option.toArray(
      Option.map(replied, (message) => activitySubjectKey("chatMessage", message.id)),
    ),
  ]);

  yield* Effect.forEach(
    subjectKeys,
    (subjectKey) => clearActivityItemOnAct({ memberId, subjectKey, act: "reply" }),
    { discard: true },
  );
});

const POST_READ_KEY_PREFIX = NotificationKeys.post("");

const AGENT_CHAT_READ_KEY_PREFIX = NotificationKeys.agentConversation("");

const subjectIdAfter = (readKey: string, prefix: string) =>
  pipe(
    Option.liftPredicate(readKey, (key) => key.startsWith(prefix)),
    Option.map((key) => key.slice(prefix.length)),
    Option.filter((id) => id.length > 0 && !id.includes(":")),
  );

const subjectOpenedBy = (readKey: string) =>
  Option.firstSomeOf([
    Option.map(subjectIdAfter(readKey, POST_READ_KEY_PREFIX), (id) =>
      activitySubjectKey("conversation", id),
    ),
    Option.map(subjectIdAfter(readKey, AGENT_CHAT_READ_KEY_PREFIX), (id) =>
      activitySubjectKey("agentChat", id),
    ),
  ]);

export interface ClearActivityOnConversationOpenOptions {
  readonly memberId: string;
  readonly readKey: string;
}

export const clearActivityOnConversationOpen = Effect.fn("activity.clearOnConversationOpen")(
  function* ({ memberId, readKey }: ClearActivityOnConversationOpenOptions) {
    const subjectKey = subjectOpenedBy(readKey);
    if (Option.isNone(subjectKey)) return;

    const now = yield* Clock.currentTimeMillis;
    const activity = yield* loadActivityBySubject(memberId, subjectKey.value);

    yield* Effect.transposeMapOption(
      Option.filter(activity, ({ row }) => row.deletedAt === null),
      (current) =>
        writeActivityIfChanged(current, {
          ...current,
          row: settleLegacyActivityAct({ row: current.row, act: "open", now }),
        }),
    );
  },
);
