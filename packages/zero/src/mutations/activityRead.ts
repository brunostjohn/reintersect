import { TransactionService } from "@reintersect/effect/clientServices";
import {
  type ActivityReason,
  type ActivityReasonEntry,
  activitySubjectKey,
  readActivityRow,
  withoutActivityRequestReasons,
  withoutActivitySources,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, HashSet, Option } from "effect";
import { builder } from "#builder";
import { loadActivityBySubject, toActivity, writeActivityIfChanged } from "#mutations/activityRow";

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
      .where("deletedAt", "IS", null),
  );
  const activities = yield* Effect.forEach(rows, toActivity);
  const read = yield* readMessageIds({
    teamId,
    readEntryId,
    messageIds: Array.dedupe(
      Array.flatMap(activities, ({ row }) =>
        Array.appendAll(
          Array.filterMap(row.reasons, messageReadTarget),
          row.subject.kind === "chatMessage" ? [row.subject.id] : [],
        ),
      ),
    ),
  });

  yield* Effect.forEach(
    activities,
    Effect.fn("activity.read.chatItem")(function* (activity) {
      const { row } = activity;
      const followsConversation =
        row.subject.kind === "conversation" &&
        Array.some(row.reasons, ({ reason }) => reason === "inConversation");
      const caughtUp =
        followsConversation &&
        (yield* conversationReadThrough({ teamId, postId: row.subject.id, readEntryId }));
      const seenSources = Array.filterMap(row.reasons, (entry) =>
        Option.exists(messageReadTarget(entry), (target) => HashSet.has(read, target))
          ? Option.some(entry.sourceKey)
          : Option.none(),
      );
      const settled = withoutActivitySources(row, seenSources);
      const messageRead = row.subject.kind === "chatMessage" && HashSet.has(read, row.subject.id);

      yield* writeActivityIfChanged(activity, {
        ...activity,
        row: caughtUp || messageRead ? readActivityRow(settled, now) : settled,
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
  const activity = yield* loadActivityBySubject(
    memberId,
    activitySubjectKey("dm", partnerMemberId),
  );

  yield* Effect.transposeMapOption(
    Option.filter(activity, ({ row }) => row.deletedAt === null),
    (current) =>
      writeActivityIfChanged(current, {
        ...current,
        row: withoutActivityRequestReasons(current.row, DM_READ_REASONS),
      }),
  );
});
