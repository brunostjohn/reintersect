import type { SessionCtx } from "#helpers/index";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  ACTIVITY_ACT_CLEARS,
  ACTIVITY_SNOOZE_MAX_MS,
  type ActivityAct,
  ActivityDoneViaSchema,
  type ActivityItemFields,
  ActivityReasonEntriesSchema,
  ActivitySnoozePresetSchema,
  activitySubjectKey,
  clearActivityOnAct,
  isFutureWithin,
  markActivityDone,
  markActivitySeen,
  NotificationKeys,
  snoozeActivity,
  undoActivityDone,
  unsnoozeActivity,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";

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

interface ActivityItemZeroRow {
  readonly id: string;
  readonly tier: ActivityItemFields["tier"];
  readonly reason: ActivityItemFields["reason"];
  readonly reasonActorId?: string | null | undefined;
  readonly reasonAt: number;
  readonly reasons: unknown;
  readonly sourceKeys: ReadonlyArray<string>;
  readonly primaryVerb?: ActivityItemFields["primaryVerb"] | undefined;
  readonly target?: string | null | undefined;
  readonly urgency: number;
  readonly state: ActivityItemFields["state"];
  readonly snoozedUntil?: number | null | undefined;
  readonly snoozeUntilReply: boolean;
  readonly snoozedReason?: ActivityItemFields["snoozedReason"] | undefined;
  readonly seenAt?: number | null | undefined;
  readonly doneAt?: number | null | undefined;
  readonly lastEventAt: number;
  readonly newCount: number;
}

export const toFields = Effect.fn("activity.toFields")(function* (row: ActivityItemZeroRow) {
  const reasons = yield* Schema.decodeUnknown(ActivityReasonEntriesSchema)(row.reasons).pipe(
    Effect.orDie,
  );

  return {
    tier: row.tier,
    reason: row.reason,
    reasonActorId: row.reasonActorId ?? null,
    reasonAt: row.reasonAt,
    primaryVerb: row.primaryVerb ?? null,
    target: row.target ?? null,
    urgency: row.urgency,
    reasons,
    sourceKeys: row.sourceKeys,
    state: row.state,
    snoozedUntil: row.snoozedUntil ?? null,
    snoozeUntilReply: row.snoozeUntilReply,
    snoozedReason: row.snoozedReason ?? null,
    seenAt: row.seenAt ?? null,
    doneAt: row.doneAt ?? null,
    lastEventAt: row.lastEventAt,
    newCount: row.newCount,
  } satisfies ActivityItemFields;
});

const loadMyItem = Effect.fn("activity.loadMyItem")(function* (ctx: SessionCtx, id: string) {
  const tx = yield* TransactionService;

  const row = yield* tx
    .run(builder.activityItem.where("id", "=", id).where("memberId", "=", ctx.memberId).one())
    .pipe(Effect.andThen(Option.fromNullable));

  return { row, fields: yield* toFields(row) };
});

interface WriteFieldsOptions {
  readonly id: string;
  readonly fields: ActivityItemFields;
}

export const writeFields = Effect.fn("activity.writeFields")(function* ({
  id,
  fields,
}: WriteFieldsOptions) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;

  yield* tx.mutate.activityItem.update({
    id,
    tier: fields.tier,
    reason: fields.reason,
    reasonActorId: fields.reasonActorId,
    reasonAt: fields.reasonAt,
    primaryVerb: fields.primaryVerb,
    target: fields.target,
    urgency: fields.urgency,
    reasons: [...fields.reasons],
    sourceKeys: [...fields.sourceKeys],
    state: fields.state,
    snoozedUntil: fields.snoozedUntil,
    snoozeUntilReply: fields.snoozeUntilReply,
    snoozedReason: fields.snoozedReason,
    seenAt: fields.seenAt,
    doneAt: fields.doneAt,
    newCount: fields.newCount,
    updatedAt: now,
  });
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
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;
  const row = yield* tx.run(
    builder.activityItem
      .where("memberId", "=", memberId)
      .where("subjectKey", "=", subjectKey)
      .one(),
  );
  if (row === undefined || row.state === "done") return;

  const fields = yield* toFields(row);

  yield* writeFields({ id: row.id, fields: clearActivityOnAct({ existing: fields, act, now }) });
});

export const activityItemClientMutators = {
  done: defineEffectMutator(
    ActivityDoneArgsSchema,
    Effect.fn("activity.done.client")(function* ({ args: { id }, ctx }) {
      const now = yield* Clock.currentTimeMillis;
      const { row, fields } = yield* loadMyItem(ctx, id);

      yield* writeFields({ id, fields: markActivityDone(fields, now) });

      return { reason: row.reason };
    }),
  ),
  undone: defineEffectMutator(
    ActivityItemArgsSchema,
    Effect.fn("activity.undone.client")(function* ({ args: { id }, ctx }) {
      const { fields } = yield* loadMyItem(ctx, id);

      yield* writeFields({ id, fields: undoActivityDone(fields) }).pipe(
        Effect.when(() => fields.state === "done"),
      );
    }),
  ),
  snooze: defineEffectMutator(
    ActivitySnoozeArgsSchema,
    Effect.fn("activity.snooze.client")(function* ({ args: { id, preset, until }, ctx }) {
      const now = yield* Clock.currentTimeMillis;
      const { fields } = yield* loadMyItem(ctx, id);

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

      yield* writeFields({ id, fields: snoozeActivity(fields, { until, untilReply }) });
    }),
  ),
  unsnooze: defineEffectMutator(
    ActivityItemArgsSchema,
    Effect.fn("activity.unsnooze.client")(function* ({ args: { id }, ctx }) {
      const { fields } = yield* loadMyItem(ctx, id);

      yield* writeFields({ id, fields: unsnoozeActivity(fields) });
    }),
  ),
  markSeen: defineEffectMutator(
    ActivityItemArgsSchema,
    Effect.fn("activity.markSeen.client")(function* ({ args: { id }, ctx }) {
      const now = yield* Clock.currentTimeMillis;
      const { fields } = yield* loadMyItem(ctx, id);

      yield* writeFields({ id, fields: markActivitySeen(fields, now) }).pipe(
        Effect.when(() => fields.state === "new"),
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
    const tx = yield* TransactionService;

    const subjectKey = subjectOpenedBy(readKey);
    if (Option.isNone(subjectKey)) return;

    const now = yield* Clock.currentTimeMillis;
    const row = yield* tx.run(
      builder.activityItem
        .where("memberId", "=", memberId)
        .where("subjectKey", "=", subjectKey.value)
        .one(),
    );
    if (row === undefined || row.state === "done") return;

    const fields = yield* toFields(row);
    const clearsOnOpen = Array.some(fields.reasons, ({ reason }) =>
      Array.contains(ACTIVITY_ACT_CLEARS.open, reason),
    );

    yield* writeFields({
      id: row.id,
      fields: clearActivityOnAct({ existing: fields, act: "open", now }),
    }).pipe(Effect.when(() => clearsOnOpen));
  },
);
