import type {
  ConversationEvent,
  ConversationEventReply,
} from "$lib/components/teams/postView/types";
import { getContext, setContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";

const COMMENT_SUBSCRIPTION_CTX_KEY = "commentSubscriptionState";

type ThreadSubscriberRow = NonNullable<ConversationEventReply["subscribers"]>;

interface PostWatermark {
  lastSeenTime: number | null | undefined;
  complete: boolean;
}

interface CommentSubscriptionStateOptions {
  events: readonly ConversationEvent[];
  complete: boolean;
  postWatermark: PostWatermark;
}

class CommentSubscriptionState {
  #subscribersByReplyId = new SvelteMap<string, ThreadSubscriberRow | null>();
  #complete;
  #postWatermark;

  constructor(options: () => CommentSubscriptionStateOptions) {
    this.#postWatermark = $derived(options().postWatermark);
    this.#complete = $derived(options().complete);

    $effect(() => {
      const next = new Map<string, ThreadSubscriberRow | null>(
        options().events.flatMap((event) =>
          event.reply ? [[event.reply.id, event.reply.subscribers ?? null]] : [],
        ),
      );

      for (const [replyId, subscriber] of next) {
        if (this.#subscribersByReplyId.get(replyId) !== subscriber) {
          this.#subscribersByReplyId.set(replyId, subscriber);
        }
      }

      for (const replyId of [...this.#subscribersByReplyId.keys()]) {
        if (!next.has(replyId)) this.#subscribersByReplyId.delete(replyId);
      }
    });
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

  get postWatermark() {
    return this.#postWatermark;
  }
}

export const provideCommentSubscriptionState = (options: () => CommentSubscriptionStateOptions) =>
  setContext(COMMENT_SUBSCRIPTION_CTX_KEY, new CommentSubscriptionState(options));

export const useCommentSubscriptionState = () =>
  getContext<CommentSubscriptionState | undefined>(COMMENT_SUBSCRIPTION_CTX_KEY);
