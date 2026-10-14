import { TransactionService } from "@reintersect/effect/clientServices";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { builder } from "#builder";
import { isActiveTeamMemberBySession, type SessionCtx } from "#helpers/index";
import { maxActivityId } from "#mutations/activity";

const POST_READ_KEY_PREFIX = NotificationKeys.post("");

interface PostSubscriberReadState {
  readonly id: string;
  readonly hasUnreadActivity: boolean;
  readonly lastSeenActivityId: string | null;
}

interface MarkPostSubscriberReadOptions {
  readonly subscriber: PostSubscriberReadState;
  readonly seenActivityId: string | null;
}

export const markPostSubscriberRead = Effect.fn("post.markSubscriberRead.client")(function* ({
  subscriber,
  seenActivityId,
}: MarkPostSubscriberReadOptions) {
  const tx = yield* TransactionService;

  const lastSeenActivityId =
    seenActivityId === null
      ? subscriber.lastSeenActivityId
      : maxActivityId(subscriber.lastSeenActivityId, seenActivityId);

  if (!subscriber.hasUnreadActivity && lastSeenActivityId === subscriber.lastSeenActivityId) return;

  yield* tx.mutate.teamMessageBoardPostSubscriber.update({
    id: subscriber.id,
    hasUnreadActivity: false,
    lastSeenActivityId,
  });
});

interface ConversationSubscriber extends PostSubscriberReadState {
  readonly postId: string;
}

export const markConversationSubscriberRead = Effect.fn(
  "post.markConversationSubscriberRead.client",
)(function* (subscriber: ConversationSubscriber) {
  const tx = yield* TransactionService;

  const latestReply = yield* tx.run(
    builder.teamMessageBoardPostEvent
      .where("rootPostId", "=", subscriber.postId)
      .where("kind", "=", "reply")
      .orderBy("id", "desc")
      .one(),
  );

  yield* markPostSubscriberRead({ subscriber, seenActivityId: latestReply?.id ?? null });
});

interface MarkChatConversationOpenedOptions {
  readonly ctx: SessionCtx;
  readonly readKey: string;
}

export const markChatConversationOpened = Effect.fn("post.markChatConversationOpened.client")(
  function* ({ ctx, readKey }: MarkChatConversationOpenedOptions) {
    const tx = yield* TransactionService;

    if (!readKey.startsWith(POST_READ_KEY_PREFIX)) return;

    const post = yield* tx.run(
      builder.teamMessageBoardPost
        .where("id", "=", readKey.slice(POST_READ_KEY_PREFIX.length))
        .whereExists("team", (team) => team.where("kind", "=", "chat"))
        .one(),
    );
    if (post === undefined) return;

    const subscriber = yield* tx.run(
      builder.teamMessageBoardPostSubscriber
        .where("postId", "=", post.id)
        .whereExists("teamMember", (teamMember) =>
          isActiveTeamMemberBySession(ctx)(teamMember).where("teamId", "=", post.teamId),
        )
        .one(),
    );
    if (subscriber === undefined) return;

    yield* markConversationSubscriberRead(subscriber);
  },
);
