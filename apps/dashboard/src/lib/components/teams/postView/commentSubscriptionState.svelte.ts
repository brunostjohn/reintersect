import type {
  ConversationEvent,
  ConversationEventReply,
} from "$lib/components/teams/postView/types";
import { Array, Option } from "effect";
import { getContext, setContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";

const COMMENT_SUBSCRIPTION_CTX_KEY = "commentSubscriptionState";

type ThreadSubscriberRow = NonNullable<ConversationEventReply["subscribers"]>;

interface CommentSubscriptionStateOptions {
  events: readonly ConversationEvent[];
  complete: boolean;
}

class CommentSubscriptionState {
  #subscribersByReplyId = new SvelteMap<string, ThreadSubscriberRow | null>();
  #complete;

  constructor(options: () => CommentSubscriptionStateOptions) {
    this.#complete = $derived(options().complete);

    $effect(() => {
      const next = new Map<string, ThreadSubscriberRow | null>(
        Array.filterMap(options().events, (event) =>
          event.reply
            ? Option.some([event.reply.id, event.reply.subscribers ?? null] as const)
            : Option.none(),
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

  get complete() {
    return this.#complete;
  }
}

export const provideCommentSubscriptionState = (options: () => CommentSubscriptionStateOptions) =>
  setContext(COMMENT_SUBSCRIPTION_CTX_KEY, new CommentSubscriptionState(options));

export const useCommentSubscriptionState = () =>
  getContext<CommentSubscriptionState | undefined>(COMMENT_SUBSCRIPTION_CTX_KEY);
