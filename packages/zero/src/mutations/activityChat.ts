import type { ActivityDomainAct, ActivityStreamPosition } from "@reintersect/effect/schema";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Clock, Effect, Option, Order } from "effect";
import { builder } from "#builder";
import { applyActivityActs } from "#mutations/activityActs";

interface CoveredEntryOptions {
  readonly teamId: string;
  readonly readEntryId: string;
}

interface ConversationEntryOptions extends CoveredEntryOptions {
  readonly postId: string;
  readonly after: boolean;
}

const conversationEntry = Effect.fn("activity.chat.conversationEntry")(function* ({
  teamId,
  readEntryId,
  postId,
  after,
}: ConversationEntryOptions) {
  const tx = yield* TransactionService;

  const inConversation = builder.circleStreamEntry
    .where("teamId", "=", teamId)
    .where(({ or, cmp, exists }) =>
      or(
        cmp("postId", "=", postId),
        exists("message", (message) => message.where("postId", "=", postId)),
      ),
    );

  return yield* tx
    .run(
      after
        ? inConversation.where("id", ">", readEntryId).one()
        : inConversation.where("id", "<=", readEntryId).orderBy("id", "desc").one(),
    )
    .pipe(Effect.map(Option.fromNullable));
});

const coveredReplyEvent = Effect.fn("activity.chat.coveredReplyEvent")(function* ({
  teamId,
  readEntryId,
  postId,
}: CoveredEntryOptions & { readonly postId: string }) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(
      builder.teamMessageBoardPostEvent
        .where("rootPostId", "=", postId)
        .whereExists("reply", (reply) =>
          reply.whereExists("streamEntry", (entry) =>
            entry.where("teamId", "=", teamId).where("id", "<=", readEntryId),
          ),
        )
        .orderBy("id", "desc")
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));
});

const messageEntryCovered = Effect.fn("activity.chat.messageEntryCovered")(function* ({
  teamId,
  readEntryId,
  messageId,
}: CoveredEntryOptions & { readonly messageId: string }) {
  const tx = yield* TransactionService;

  const entry = yield* tx.run(
    builder.circleStreamEntry
      .where("teamId", "=", teamId)
      .where("messageId", "=", messageId)
      .where("id", "<=", readEntryId)
      .one(),
  );

  return entry !== undefined;
});

export interface ReadChatActivityThroughOptions {
  readonly memberId: string;
  readonly teamId: string;
  readonly readEntryId: string;
}

export const readChatActivityThrough = Effect.fn("activity.chat.readThrough")(function* ({
  memberId,
  teamId,
  readEntryId,
}: ReadChatActivityThroughOptions) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;
  const rows = yield* tx.run(
    builder.activityItem
      .where("memberId", "=", memberId)
      .where("circleId", "=", teamId)
      .where("unread", "=", true)
      .where("deletedAt", "IS", null),
  );
  const acts = yield* Effect.forEach(
    rows,
    ({ subjectKind, subjectId, lastStreamKey, lastEventAt }) => {
      if (subjectKind === "chatMessage" && lastStreamKey != null) {
        return Effect.succeedSome<ActivityDomainAct>({
          _tag: "readThrough",
          memberId,
          subject: { kind: "chatMessage", id: subjectId },
          position: { streamKind: "circleChat", streamId: teamId, key: readEntryId },
          at: now,
        });
      }

      if (subjectKind === "chatMessage") {
        return Effect.map(
          messageEntryCovered({ teamId, readEntryId, messageId: subjectId }),
          (covered) =>
            Option.liftPredicate<ActivityDomainAct>(
              {
                _tag: "readThrough",
                memberId,
                subject: { kind: "chatMessage", id: subjectId },
                position: null,
                at: Math.max(now, lastEventAt),
              },
              () => covered,
            ),
        );
      }

      if (subjectKind !== "conversation") return Effect.succeedNone;

      const subject = { kind: "conversation" as const, id: subjectId };

      if (lastStreamKey == null) {
        return Effect.map(
          conversationEntry({ teamId, readEntryId, postId: subjectId, after: true }),
          (later) =>
            Option.liftPredicate<ActivityDomainAct>(
              { _tag: "readThrough", memberId, subject, position: null, at: now },
              () => Option.isNone(later),
            ),
        );
      }

      return Effect.map(
        Effect.all([
          conversationEntry({ teamId, readEntryId, postId: subjectId, after: false }),
          coveredReplyEvent({ teamId, readEntryId, postId: subjectId }),
        ]),
        ([entry, replyEvent]) =>
          Array.match(Array.getSomes([entry, replyEvent]), {
            onEmpty: () => Option.none<ActivityDomainAct>(),
            onNonEmpty: (covered) =>
              Option.some<ActivityDomainAct>({
                _tag: "readThrough",
                memberId,
                subject,
                position: {
                  streamKind: "conversation",
                  streamId: subjectId,
                  key: Array.max(
                    Array.map(covered, ({ id }) => id),
                    Order.string,
                  ),
                },
                at: now,
              }),
          }),
      );
    },
  );

  yield* applyActivityActs(Array.getSomes(acts));
});

export interface ReplyActivityFromChatOptions {
  readonly memberId: string;
  readonly teamId: string;
  readonly postId: string | null | undefined;
  readonly filedPostId: Option.Option<string>;
  readonly replyToMessageId: string | null | undefined;
  readonly eventId: string;
  readonly at: number;
}

export const replyActivityFromChat = Effect.fn("activity.chat.reply")(function* ({
  memberId,
  teamId,
  postId,
  filedPostId,
  replyToMessageId,
  eventId,
  at,
}: ReplyActivityFromChatOptions) {
  const tx = yield* TransactionService;

  const replied = yield* Effect.transposeMapOption(Option.fromNullable(replyToMessageId), (id) =>
    tx.run(builder.teamMessageBoardPostComment.where("id", "=", id).one()),
  ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));
  const conversationIds = Array.dedupe([
    ...Option.toArray(Option.fromNullable(postId)),
    ...Option.toArray(Option.flatMapNullable(replied, (message) => message.postId)),
  ]);
  const filedMessages = yield* Effect.forEach(conversationIds, (id) =>
    tx.run(
      builder.activityItem
        .where("memberId", "=", memberId)
        .where("subjectKind", "=", "chatMessage")
        .whereExists("message", (message) => message.where("postId", "=", id)),
    ),
  );
  const streamPosition: ActivityStreamPosition = {
    streamKind: "circleChat",
    streamId: teamId,
    key: eventId,
  };
  const conversationActs = Array.map(conversationIds, (id) => ({
    subject: { kind: "conversation" as const, id },
    position: Option.contains(filedPostId, id)
      ? { streamKind: "conversation" as const, streamId: id, key: eventId }
      : null,
  }));
  const messageActs = Array.map(
    Array.dedupe([
      ...Array.map(Array.flatten(filedMessages), ({ subjectId }) => subjectId),
      ...Option.toArray(Option.map(replied, ({ id }) => id)),
    ]),
    (id) => ({ subject: { kind: "chatMessage" as const, id }, position: streamPosition }),
  );

  yield* applyActivityActs(
    Array.flatMap(
      [...conversationActs, ...messageActs],
      (target): Array<ActivityDomainAct> => [
        { _tag: "replied", memberId, at, ...target },
        { _tag: "readThrough", memberId, at, ...target },
      ],
    ),
  );
});
