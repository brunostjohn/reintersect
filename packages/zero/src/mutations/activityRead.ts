import { TransactionService } from "@reintersect/effect/clientServices";
import {
  type ActivityReason,
  type ActivityReasonEntry,
  activitySubjectKey,
  removeActivityReasons,
  removeActivitySources,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, HashSet, Option } from "effect";
import { builder } from "#builder";
import { toFields, writeFields } from "#mutations/activityItem";

export const CHAT_MESSAGE_READ_REASONS: ReadonlyArray<ActivityReason> = [
  "mentioned",
  "repliedToYou",
];

export const DM_READ_REASONS: ReadonlyArray<ActivityReason> = ["direct"];

const messageReadTarget = ({ reason, target }: ActivityReasonEntry) =>
  Array.contains(CHAT_MESSAGE_READ_REASONS, reason) ? Option.fromNullable(target) : Option.none();

interface ReadMessageIdsOptions {
  readonly teamId: string;
  readonly readEntryId: string;
  readonly messageIds: ReadonlyArray<string>;
}

const readMessageIds = Effect.fn("activity.read.messageIds")(function* ({
  teamId,
  readEntryId,
  messageIds,
}: ReadMessageIdsOptions) {
  const tx = yield* TransactionService;

  if (Array.isEmptyReadonlyArray(messageIds)) return HashSet.empty<string>();

  const entries = yield* tx.run(
    builder.circleStreamEntry
      .where("teamId", "=", teamId)
      .where("id", "<=", readEntryId)
      .where("messageId", "IN", [...messageIds]),
  );

  return HashSet.fromIterable(
    Array.filterMap(entries, ({ messageId }) => Option.fromNullable(messageId)),
  );
});

interface ConversationReadThroughOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly readEntryId: string;
}

const conversationReadThrough = Effect.fn("activity.read.conversation")(function* ({
  teamId,
  postId,
  readEntryId,
}: ConversationReadThroughOptions) {
  const tx = yield* TransactionService;

  const later = yield* tx.run(
    builder.circleStreamEntry
      .where("teamId", "=", teamId)
      .where("id", ">", readEntryId)
      .where(({ or, cmp, exists }) =>
        or(
          cmp("postId", "=", postId),
          exists("message", (message) => message.where("postId", "=", postId)),
        ),
      )
      .one(),
  );

  return later === undefined;
});

export interface ClearChatActivityReadThroughOptions {
  readonly memberId: string;
  readonly teamId: string;
  readonly readEntryId: string;
}

export const clearChatActivityReadThrough = Effect.fn("activity.read.chatThrough")(function* ({
  memberId,
  teamId,
  readEntryId,
}: ClearChatActivityReadThroughOptions) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;
  const rows = yield* tx.run(
    builder.activityItem
      .where("memberId", "=", memberId)
      .where("circleId", "=", teamId)
      .where("state", "!=", "done"),
  );
  const items = yield* Effect.forEach(rows, (row) =>
    Effect.map(toFields(row), (fields) => ({ row, fields })),
  );
  const read = yield* readMessageIds({
    teamId,
    readEntryId,
    messageIds: Array.dedupe(
      Array.flatMap(items, ({ fields }) => Array.filterMap(fields.reasons, messageReadTarget)),
    ),
  });

  yield* Effect.forEach(
    items,
    Effect.fn("activity.read.chatItem")(function* ({ row, fields }) {
      const followsConversation =
        row.subjectKind === "conversation" &&
        Array.some(fields.reasons, ({ reason }) => reason === "inConversation");
      const caughtUp =
        followsConversation &&
        (yield* conversationReadThrough({ teamId, postId: row.subjectId, readEntryId }));
      const seen = Array.filter(
        fields.reasons,
        (entry) =>
          (entry.reason === "inConversation" && caughtUp) ||
          Option.exists(messageReadTarget(entry), (target) => HashSet.has(read, target)),
      );

      if (Array.isEmptyReadonlyArray(seen)) return;

      yield* writeFields({
        id: row.id,
        fields: removeActivitySources({
          existing: fields,
          sourceKeys: Array.map(seen, ({ sourceKey }) => sourceKey),
          now,
        }),
      });
    }),
    { discard: true },
  );
});

export interface ClearDmActivityOnReadOptions {
  readonly memberId: string;
  readonly partnerMemberId: string;
}

export const clearDmActivityOnRead = Effect.fn("activity.read.dm")(function* ({
  memberId,
  partnerMemberId,
}: ClearDmActivityOnReadOptions) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;
  const row = yield* tx.run(
    builder.activityItem
      .where("memberId", "=", memberId)
      .where("subjectKey", "=", activitySubjectKey("dm", partnerMemberId))
      .one(),
  );
  if (row === undefined || row.state === "done") return;

  const fields = yield* toFields(row);
  if (!Array.some(fields.reasons, ({ reason }) => Array.contains(DM_READ_REASONS, reason))) return;

  yield* writeFields({
    id: row.id,
    fields: removeActivityReasons({ existing: fields, reasons: DM_READ_REASONS, now }),
  });
});
