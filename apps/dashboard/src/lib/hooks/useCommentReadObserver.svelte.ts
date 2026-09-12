import type { Attachment } from "svelte/attachments";
import type { ConversationEventReply } from "$lib/components/teams/postView/types";
import { SvelteMap } from "svelte/reactivity";
import { useCommentSubscriptionState } from "$lib/components/teams/postView/commentSubscriptionState.svelte";
import { useReadMarkQueue } from "$lib/components/teams/postView/readMarkQueue.svelte";
import { useRowVisibility } from "$lib/components/zero";
import { invariant } from "$lib/utils";

const latchedSeenByCommentId = new SvelteMap<string, boolean>();

const commentWatermark = (comment: ConversationEventReply) => {
  const subscriptionState = useCommentSubscriptionState();

  if (comment.repliesToId === null) {
    return {
      get lastSeenTime() {
        return subscriptionState?.postWatermark.lastSeenTime;
      },
      get complete() {
        return subscriptionState?.postWatermark.complete === true;
      },
    };
  }

  const { repliesToId } = comment;
  invariant(repliesToId, "Subreply must have a repliesToId");

  return {
    get lastSeenTime() {
      return subscriptionState?.threadSubscriber(repliesToId)?.lastSeenSubreplyTime;
    },
    get complete() {
      return subscriptionState?.complete === true;
    },
  };
};

class CommentReadObserverStore {
  #readMarkQueue = useReadMarkQueue();
  #rowVisibility = useRowVisibility();
  #inViewport = $state(false);
  #target = $state<HTMLElement | null>(null);
  #visibilityThreshold = $state(0.5);
  #enabled;
  #lastSeenTime;
  #watermarkComplete;

  readonly #attachment: Attachment<HTMLElement> = (target) => {
    this.#target = target;
    return () => {
      if (this.#target === target) this.#target = null;
    };
  };

  /**
   * Whether the reply was seen prior to page load (based on lastSeenReplyTime)
   */
  #seen = $state(false);

  #loaded = $state(false);
  #markedAsRead = $state(false);

  #comment: ConversationEventReply;

  get seen() {
    return this.#seen;
  }

  get loaded() {
    return this.#loaded;
  }

  get attachment() {
    return this.#attachment;
  }

  constructor(getComment: () => ConversationEventReply, getEnabled: () => boolean) {
    this.#comment = getComment();
    this.#enabled = $derived(getEnabled());

    const watermark = commentWatermark(this.#comment);
    this.#lastSeenTime = $derived(watermark.lastSeenTime);
    this.#watermarkComplete = $derived(watermark.complete);

    const latched = latchedSeenByCommentId.get(this.#comment.id);
    if (latched !== undefined) {
      this.#seen = latched;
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

      this.#seen = seen;
    });

    $effect(() => {
      if (!this.#loaded) return;
      if (this.#seen || this.#markedAsRead || !this.#target || !this.#enabled) return;
      if (!this.#rowVisibility) return;

      const target = this.#target;
      const root = this.#rowVisibility.root ?? target.ownerDocument.documentElement;
      const updateThreshold = () => {
        const { height } = target.getBoundingClientRect();
        const viewportHeight = root.clientHeight;
        this.#visibilityThreshold =
          height > 0 && viewportHeight > 0 ? 0.5 * Math.min(1, viewportHeight / height) : 0.5;
      };
      const resizeObserver = new ResizeObserver(updateThreshold);
      resizeObserver.observe(target);
      resizeObserver.observe(root);
      updateThreshold();

      return () => resizeObserver.disconnect();
    });

    $effect(() => {
      if (!this.#loaded) return;
      if (this.#seen || this.#markedAsRead || !this.#target || !this.#enabled) return;
      if (!this.#rowVisibility) return;

      const stopObserving = this.#rowVisibility.observe(
        this.#target,
        (visible) => {
          this.#inViewport = visible;
        },
        { rootMargin: "0px", threshold: this.#visibilityThreshold },
      );

      return () => {
        this.#inViewport = false;
        stopObserving();
      };
    });

    $effect(() => {
      if (this.#enabled && this.#inViewport && this.#readMarkQueue?.canMarkRead) {
        this.#reportRead();
      }
    });
  }

  #reportRead() {
    if (this.#markedAsRead) return;
    this.#markedAsRead = true;

    invariant(this.#comment.id, "Comment ID is required");
    this.#seen = true;
    latchedSeenByCommentId.set(this.#comment.id, true);
    this.#readMarkQueue?.report({
      id: this.#comment.id,
      createdAt: this.#comment.createdAt,
      repliesToId: this.#comment.repliesToId,
    });
  }
}

export const useCommentReadObserver = (
  getComment: () => ConversationEventReply,
  getEnabled: () => boolean = () => true,
) => new CommentReadObserverStore(getComment, getEnabled);
