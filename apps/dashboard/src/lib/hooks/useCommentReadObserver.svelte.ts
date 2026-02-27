import type { QueryResultType } from "@reintersect/database/zero";
import { mutators, queries } from "@reintersect/backend/zero";
import { IsInViewport } from "runed";
import { useZero, useZeroQuery } from "$lib/components/zero";
import { invariant } from "$lib/utils";

type ReplyType = NonNullable<
  NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number]
>;

type SubreplyType = NonNullable<
  NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number]["replies"][number]
>;

type UseCommentReadObserverOptions =
  | { reply: ReplyType; subreply?: undefined }
  | { subreply: SubreplyType; reply?: undefined };

class CommentReadObserverStore {
  #getOptions: () => UseCommentReadObserverOptions;

  #z = useZero();
  #isSubscribed;
  #inViewport: IsInViewport | null = null;
  #lastSeenTime;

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

  #comment;
  #isSubreply;

  constructor(getOptions: () => UseCommentReadObserverOptions) {
    this.#getOptions = getOptions;
    this.#comment = $derived(this.#getOptions().subreply ?? this.#getOptions().reply);
    this.#isSubreply = $derived(!!this.#getOptions().subreply);

    const opts = getOptions();
    if (opts.subreply) {
      this.#isSubscribed = useZeroQuery(() =>
        queries.posts.isSubscribedToComment({
          commentId: this.#getOptions().subreply!.repliesToId!,
        }),
      );
    } else {
      this.#isSubscribed = useZeroQuery(() =>
        queries.posts.isSubscribed({ postId: this.#getOptions().reply!.postId }),
      );
    }
    this.#lastSeenTime = $derived(
      this.#isSubreply
        ? (this.#isSubscribed?.current as { lastSeenSubreplyTime?: number })?.lastSeenSubreplyTime
        : (this.#isSubscribed?.current as { lastSeenReplyTime?: number })?.lastSeenReplyTime,
    );

    $effect(() => {
      // Wait for the subscription query to finish loading (complete), not just for data to exist
      if (this.#isSubscribed?.details?.type !== "complete") {
        return;
      }
      if (this.#loaded) return;

      this.#loaded = true;

      // Initialize hasSeenReply only on page load
      this.hasSeenReply = this.#comment!.createdAt <= (this.#lastSeenTime ?? 0);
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
        this.#markAsRead();
      }
    });
  }

  #cleanupObserver() {
    if (this.#inViewport) {
      this.#inViewport.observer.stop();
      this.#inViewport = null;
    }
  }

  #markAsRead() {
    if (this.#markedAsRead) return;
    this.#markedAsRead = true;

    invariant(this.#comment?.id, "Comment ID is required");
    this.#z.mutate(mutators.comment.markAsRead({ commentId: this.#comment.id }));
  }
}

export const useCommentReadObserver = (options: () => UseCommentReadObserverOptions) =>
  new CommentReadObserverStore(options);
