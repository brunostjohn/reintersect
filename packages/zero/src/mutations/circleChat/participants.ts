import { conversationMemberId } from "@reintersect/database/circleChat";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Clock, Effect, HashSet, Option, Order } from "effect";
import { builder } from "#builder";

interface AuthoredMessage {
  readonly authorId: string;
  readonly createdAt: number;
}

const findConversationMember = Effect.fn("circleChat.findConversationMember.client")(function* (
  postId: string,
  memberId: string,
) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(
      builder.conversationMember
        .where("postId", "=", postId)
        .where("memberId", "=", memberId)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));
});

interface UpsertParticipantOptions {
  readonly postId: string;
  readonly teamId: string;
  readonly memberId: string;
  readonly authored: ReadonlyArray<AuthoredMessage>;
  readonly now: number;
}

const upsertParticipant = Effect.fn("circleChat.upsertParticipant.client")(function* ({
  postId,
  teamId,
  memberId,
  authored,
  now,
}: UpsertParticipantOptions) {
  const tx = yield* TransactionService;

  const existing = yield* findConversationMember(postId, memberId);
  const lastMessageAt = Array.reduce(authored, 0, (last, { createdAt }) =>
    Math.max(last, createdAt),
  );

  yield* Option.match(existing, {
    onNone: () =>
      tx.mutate.conversationMember.insert({
        id: conversationMemberId(postId, memberId),
        teamId,
        postId,
        memberId,
        participant: true,
        waitingOn: false,
        messageCount: authored.length,
        lastMessageAt,
        createdAt: now,
        updatedAt: now,
      }),
    onSome: (row) =>
      tx.mutate.conversationMember.update({
        id: row.id,
        participant: true,
        messageCount: row.messageCount + authored.length,
        lastMessageAt: Math.max(row.lastMessageAt ?? 0, lastMessageAt),
        updatedAt: now,
      }),
  });
});

interface TouchConversationOptions {
  readonly postId: string;
  readonly teamId: string;
  readonly messages: ReadonlyArray<AuthoredMessage>;
}

export const touchConversation = Effect.fn("circleChat.touchConversation.client")(function* ({
  postId,
  teamId,
  messages,
}: TouchConversationOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const card = yield* tx
    .run(builder.conversationCard.where("id", "=", postId).one())
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(card) || !Array.isNonEmptyReadonlyArray(messages)) return;

  const latest = Array.max(
    Array.map(messages, ({ createdAt }) => createdAt),
    Order.number,
  );

  yield* tx.mutate.conversationCard.update({
    id: postId,
    lastMessageAt: Math.max(card.value.lastMessageAt, latest),
    updatedAt: now,
  });

  const memberActors = yield* tx.run(
    builder.actor
      .where("id", "IN", Array.dedupe(Array.map(messages, ({ authorId }) => authorId)))
      .where("kind", "=", "member"),
  );
  const participants = Array.filterMap(memberActors, (actor) =>
    Option.map(Option.fromNullable(actor.memberId), (memberId) => ({
      memberId,
      authored: Array.filter(messages, ({ authorId }) => authorId === actor.id),
    })),
  );

  yield* Effect.forEach(
    participants,
    ({ memberId, authored }) => upsertParticipant({ postId, teamId, memberId, authored, now }),
    { discard: true },
  );
});

interface SyncWaitingOnOptions {
  readonly postId: string;
  readonly teamId: string;
  readonly memberIds: ReadonlyArray<string>;
  readonly since: number;
  readonly now: number;
}

export const syncWaitingOn = Effect.fn("circleChat.syncWaitingOn.client")(function* ({
  postId,
  teamId,
  memberIds,
  since,
  now,
}: SyncWaitingOnOptions) {
  const tx = yield* TransactionService;

  const currentlyWaiting = yield* tx.run(
    builder.conversationMember.where("postId", "=", postId).where("waitingOn", "=", true),
  );
  const waiting = HashSet.fromIterable(memberIds);
  const alreadyWaiting = HashSet.fromIterable(Array.map(currentlyWaiting, (row) => row.memberId));
  const cleared = Array.filter(currentlyWaiting, (row) => !HashSet.has(waiting, row.memberId));
  const added = Array.filter(Array.dedupe(memberIds), (id) => !HashSet.has(alreadyWaiting, id));

  yield* Effect.forEach(
    cleared,
    (row) =>
      tx.mutate.conversationMember.update({
        id: row.id,
        waitingOn: false,
        waitingSince: null,
        updatedAt: now,
      }),
    { discard: true },
  );
  yield* Effect.forEach(
    added,
    Effect.fn("circleChat.markWaitingOn.client")(function* (memberId) {
      const existing = yield* findConversationMember(postId, memberId);

      yield* Option.match(existing, {
        onNone: () =>
          tx.mutate.conversationMember.insert({
            id: conversationMemberId(postId, memberId),
            teamId,
            postId,
            memberId,
            participant: false,
            waitingOn: true,
            waitingSince: since,
            messageCount: 0,
            createdAt: now,
            updatedAt: now,
          }),
        onSome: (row) =>
          tx.mutate.conversationMember.update({
            id: row.id,
            waitingOn: true,
            waitingSince: since,
            updatedAt: now,
          }),
      });
    }),
    { discard: true },
  );

  return Array.isNonEmptyReadonlyArray(cleared) || Array.isNonEmptyReadonlyArray(added);
});
