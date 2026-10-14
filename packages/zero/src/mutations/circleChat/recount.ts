import type { CircleMessageRow } from "#mutations/circleChat/types";
import { conversationMemberId } from "@reintersect/database/circleChat";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Effect, Option, Order, pipe } from "effect";
import { builder } from "#builder";

interface ConversationPost {
  readonly id: string;
  readonly teamId: string;
  readonly authorId: string;
  readonly fromChat: boolean;
  readonly createdAt: number;
}

interface RecountAuthorOptions {
  readonly post: ConversationPost;
  readonly actor: { readonly id: string; readonly memberId: string };
  readonly now: number;
}

const recountAuthor = Effect.fn("circleChat.recountAuthor.client")(function* ({
  post,
  actor,
  now,
}: RecountAuthorOptions) {
  const tx = yield* TransactionService;

  const remaining = yield* tx.run(
    builder.teamMessageBoardPostComment
      .where("postId", "=", post.id)
      .where("authorId", "=", actor.id)
      .where("internal", "=", false),
  );
  const existing = yield* tx
    .run(
      builder.conversationMember
        .where("postId", "=", post.id)
        .where("memberId", "=", actor.memberId)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));
  const authoredBody = !post.fromChat && post.authorId === actor.id;
  const times = [
    ...Array.map(remaining, ({ createdAt }) => createdAt),
    ...(authoredBody ? [post.createdAt] : []),
  ];

  yield* Array.match(times, {
    onEmpty: () =>
      Effect.transposeMapOption(existing, (row) =>
        Effect.if(row.waitingOn, {
          onTrue: () =>
            tx.mutate.conversationMember.update({
              id: row.id,
              participant: false,
              messageCount: 0,
              lastMessageAt: null,
              updatedAt: now,
            }),
          onFalse: () => tx.mutate.conversationMember.delete({ id: row.id }),
        }),
      ),
    onNonEmpty: (authored) =>
      Option.match(existing, {
        onNone: () =>
          tx.mutate.conversationMember.insert({
            id: conversationMemberId(post.id, actor.memberId),
            teamId: post.teamId,
            postId: post.id,
            memberId: actor.memberId,
            participant: true,
            waitingOn: false,
            messageCount: authored.length,
            lastMessageAt: Array.max(authored, Order.number),
            createdAt: now,
            updatedAt: now,
          }),
        onSome: (row) =>
          tx.mutate.conversationMember.update({
            id: row.id,
            participant: true,
            messageCount: authored.length,
            lastMessageAt: Array.max(authored, Order.number),
            updatedAt: now,
          }),
      }),
  });
});

interface RecountSourceOptions {
  readonly postId: string;
  readonly moved: ReadonlyArray<CircleMessageRow>;
  readonly now: number;
}

const recountSource = Effect.fn("circleChat.recountSource.client")(function* ({
  postId,
  moved,
  now,
}: RecountSourceOptions) {
  const tx = yield* TransactionService;

  const card = yield* tx.run(builder.conversationCard.where("id", "=", postId).one());
  const post = yield* tx.run(builder.teamMessageBoardPost.where("id", "=", postId).one());

  if (card === undefined || post === undefined) return;

  const actors = yield* tx.run(
    builder.actor
      .where("id", "IN", Array.dedupe(Array.map(moved, ({ authorId }) => authorId)))
      .where("kind", "=", "member"),
  );
  const latestRemaining = yield* tx.run(
    builder.teamMessageBoardPostComment
      .where("postId", "=", postId)
      .where("internal", "=", false)
      .orderBy("createdAt", "desc")
      .one(),
  );
  const movedLatest = Array.reduce(moved, 0, (latest, { createdAt }) =>
    Math.max(latest, createdAt),
  );

  yield* Effect.forEach(
    Array.filterMap(actors, (actor) =>
      Option.map(Option.fromNullable(actor.memberId), (memberId) => ({ id: actor.id, memberId })),
    ),
    (actor) => recountAuthor({ post, actor, now }),
    { discard: true },
  );
  yield* tx.mutate.conversationCard
    .update({
      id: postId,
      lastMessageAt: Math.max(card.createdAt, latestRemaining?.createdAt ?? 0),
      updatedAt: now,
    })
    .pipe(Effect.when(() => movedLatest >= card.lastMessageAt));
});

interface RecountSourceConversationsOptions {
  readonly moved: ReadonlyArray<CircleMessageRow>;
  readonly now: number;
}

export const recountSourceConversations = Effect.fn("circleChat.recountSourceConversations.client")(
  function* ({ moved, now }: RecountSourceConversationsOptions) {
    const tx = yield* TransactionService;

    if (tx.location !== "server") return;

    const sourcePostIds = pipe(
      moved,
      Array.filterMap((message) => Option.fromNullable(message.postId)),
      Array.dedupe,
    );

    yield* Effect.forEach(
      sourcePostIds,
      (postId) =>
        recountSource({
          postId,
          moved: Array.filter(moved, (message) => message.postId === postId),
          now,
        }),
      { discard: true },
    );
  },
);
