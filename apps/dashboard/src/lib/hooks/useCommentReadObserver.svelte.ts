import type { ConversationEventReply } from "$lib/components/teams/postView/types";
import { queries } from "@reintersect/zero";
import { IsInViewport } from "runed";
import { useCommentSubscriptionState } from "$lib/components/teams/postView/commentSubscriptionState.svelte";
import { useReadMarkQueue } from "$lib/components/teams/postView/readMarkQueue.svelte";
import { useZeroQuery } from "$lib/components/zero";
import { invariant } from "$lib/utils";

type UseCommentReadObserverOptions =
  | { reply: ConversationEventReply; subreply?: undefined }
  | { subreply: ConversationEventReply; reply?: undefined };

const subreplyWatermark = (subreply: ConversationEventReply) => {
  const { repliesToId } = subreply;
  invariant(repliesToId, "Subreply must have a repliesToId");
  const subscriptionState = useCommentSubscriptionState();

  return {
    get lastSeenTime() {
      return subscriptionState?.threadSubscriber(repliesToId)?.lastSeenSubreplyTime;
    },
    get complete() {
      return subscriptionState?.complete === true;
    },
  };
};

const replyWatermark = (reply: ConversationEventReply) => {
  const subscriptionQuery = useZeroQuery(() =>
    queries.posts.isSubscribed({ postId: reply.postId }),
  );

  return {
    get lastSeenTime() {
      return subscriptionQuery.current?.lastSeenReplyTime;
    },
    get complete() {
      return subscriptionQuery.details?.type === "complete";
    },
  };
};

class CommentReadObserverStore {
  #readMarkQueue = useReadMarkQueue();
  #inViewport: IsInViewport | null = null;
  #lastSeenTime;
  #watermarkComplete;

  /**
   * Bindable target element - use with bind:this={hook.target}
   */
  target = $state<HTMLElement | null>(null);

  /**
   * Whether the reply was seen prior to page load (based on lastSeenReplyTime)
   */
  hasSeenReply = $state(false);

  #loaded = $state(false);
  #markedAsRead = $state(false);

  #comment: ConversationEventReply;

  constructor(getOptions: () => UseCommentReadObserverOptions) {
    const opts = getOptions();
    if (opts.subreply) {
      this.#comment = opts.subreply;
    } else {
      this.#comment = opts.reply;
    }

    const watermark = opts.subreply ? subreplyWatermark(opts.subreply) : replyWatermark(opts.reply);
    this.#lastSeenTime = $derived(watermark.lastSeenTime);
    this.#watermarkComplete = $derived(watermark.complete);

    $effect(() => {
      if (!this.#watermarkComplete) {
        return;
      }
      if (this.#loaded) return;

      this.#loaded = true;

      // Initialize hasSeenReply only on page load
      this.hasSeenReply = this.#comment.createdAt <= (this.#lastSeenTime ?? 0);
    });

    $effect(() => {
      if (!this.#loaded) return;

      // Only create the viewport observer if we haven't seen the reply, and remove it after
      if (this.hasSeenReply || this.#markedAsRead || !this.target) {
        this.#cleanupObserver();
        return;
      }

      if (!this.#inViewport) {
        this.#inViewport = new IsInViewport(() => this.target, {
          threshold: 0.5,
        });
      }

      return () => {
        this.#cleanupObserver();
      };
    });

    $effect(() => {
      if (this.#inViewport?.current) {
        this.#reportRead();
      }
    });
  }

  #cleanupObserver() {
    if (this.#inViewport) {
      this.#inViewport.observer.stop();
      this.#inViewport = null;
    }
  }

  #reportRead() {
    if (this.#markedAsRead) return;
    this.#markedAsRead = true;

    invariant(this.#comment.id, "Comment ID is required");
    this.#readMarkQueue?.report({
      id: this.#comment.id,
      createdAt: this.#comment.createdAt,
      repliesToId: this.#comment.repliesToId,
    });
  }
}

export const useCommentReadObserver = (options: () => UseCommentReadObserverOptions) =>
  new CommentReadObserverStore(options);
