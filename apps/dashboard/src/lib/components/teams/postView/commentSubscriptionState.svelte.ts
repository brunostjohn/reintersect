import type {
  ConversationEvent,
  ConversationEventReply,
} from "$lib/components/teams/postView/types";
import { getContext, setContext } from "svelte";

const COMMENT_SUBSCRIPTION_CTX_KEY = "commentSubscriptionState";

type ThreadSubscriberRow = NonNullable<ConversationEventReply["subscribers"]>;

interface CommentSubscriptionStateOptions {
  events: ConversationEvent[];
  complete: boolean;
}

class CommentSubscriptionState {
  #subscribersByReplyId;
  #complete;

  constructor(options: () => CommentSubscriptionStateOptions) {
    this.#subscribersByReplyId = $derived(
      new Map<string, ThreadSubscriberRow | null>(
        options().events.flatMap((event) =>
          event.reply ? [[event.reply.id, event.reply.subscribers ?? null]] : [],
        ),
      ),
    );
    this.#complete = $derived(options().complete);
  }

  threadSubscriber(commentId: string) {
    return this.#subscribersByReplyId.get(commentId);
  }

  isSubscribedToThread(commentId: string) {
    return this.threadSubscriber(commentId)?.receiveNotifications === true;
  }

  get complete() {
    return this.#complete;
  }
}

export const provideCommentSubscriptionState = (options: () => CommentSubscriptionStateOptions) =>
  setContext(COMMENT_SUBSCRIPTION_CTX_KEY, new CommentSubscriptionState(options));

export const useCommentSubscriptionState = () =>
  getContext<CommentSubscriptionState | undefined>(COMMENT_SUBSCRIPTION_CTX_KEY);
