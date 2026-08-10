import type { ConversationEventReply } from "$lib/components/teams/postView/types";
import { SvelteMap } from "svelte/reactivity";
import { useCommentSubscriptionState } from "$lib/components/teams/postView/commentSubscriptionState.svelte";
import { useReadMarkQueue } from "$lib/components/teams/postView/readMarkQueue.svelte";
import { useRowVisibility } from "$lib/components/zero";
import { invariant } from "$lib/utils";

const latchedSeenByCommentId = new SvelteMap<string, boolean>();

type UseCommentReadObserverOptions = { enabled?: boolean } & (
  | { reply: ConversationEventReply; subreply?: undefined }
  | { subreply: ConversationEventReply; reply?: undefined }
);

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

const replyWatermark = () => {
  const subscriptionState = useCommentSubscriptionState();

  return {
    get lastSeenTime() {
      return subscriptionState?.postWatermark.lastSeenTime;
    },
    get complete() {
      return subscriptionState?.postWatermark.complete === true;
    },
  };
};

class CommentReadObserverStore {
  #readMarkQueue = useReadMarkQueue();
  #rowVisibility = useRowVisibility();
  #inViewport = $state(false);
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

  #enabled;

  constructor(getOptions: () => UseCommentReadObserverOptions) {
    const opts = getOptions();
    this.#enabled = $derived(getOptions().enabled !== false);
    if (opts.subreply) {
      this.#comment = opts.subreply;
    } else {
      this.#comment = opts.reply;
    }

    const watermark = opts.subreply ? subreplyWatermark(opts.subreply) : replyWatermark();
    this.#lastSeenTime = $derived(watermark.lastSeenTime);
    this.#watermarkComplete = $derived(watermark.complete);

    const latched = latchedSeenByCommentId.get(this.#comment.id);
    if (latched !== undefined) {
      this.hasSeenReply = latched;
    }

    $effect(() => {
      if (!this.#watermarkComplete) {
        return;
      }
      if (this.#loaded) return;

      this.#loaded = true;

      const alreadyLatched = latchedSeenByCommentId.get(this.#comment.id);
      const seen = alreadyLatched ?? this.#comment.createdAt <= (this.#lastSeenTime ?? 0);
      if (alreadyLatched === undefined) {
        latchedSeenByCommentId.set(this.#comment.id, seen);
      }

      this.hasSeenReply = seen;
    });

    $effect(() => {
      if (!this.#loaded) return;

      // Only create the viewport observer if we haven't seen the reply, and remove it after
      if (this.hasSeenReply || this.#markedAsRead || !this.target || !this.#enabled) return;
      if (!this.#rowVisibility) return;

      return this.#rowVisibility.observe(
        this.target,
        (visible) => {
          this.#inViewport = visible;
        },
        { rootMargin: "0px", threshold: 0.5 },
      );
    });

    $effect(() => {
      if (this.#inViewport) {
        this.#reportRead();
      }
    });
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
