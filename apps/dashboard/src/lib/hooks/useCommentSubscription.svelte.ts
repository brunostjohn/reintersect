import { queries, mutators } from "@reintersect/backend/zero";
import { createId } from "@paralleldrive/cuid2";
import { dev, invariant } from "$lib/utils";
import { toast } from "svelte-sonner";
import { useZero, useZeroQuery, Z } from "$lib/components/zero";
import type { Schema } from "@reintersect/backend/zero";

interface UseCommentSubscriptionOptions {
  commentId: string;
}

class CommentSubscriptionStore {
  #commentId;
  #z: Z<Schema>;
  #subscriptionQuery;

  constructor(options: () => UseCommentSubscriptionOptions) {
    this.#z = useZero();
    this.#commentId = $derived(options().commentId);
    invariant(this.#commentId, "Comment ID is required");

    this.#subscriptionQuery = useZeroQuery(() =>
      queries.posts.isSubscribedToComment({ commentId: this.#commentId })
    );
  }

  get isSubscribed() {
    return this.#subscriptionQuery.current?.receiveNotifications ?? false;
  }

  subscribe = () => {
    const commentId = this.#commentId;

    const { client, server } = this.#z.mutate(
      mutators.comment.subscribeThread({
        commentId,
        id: createId(),
        receiveNotifications: true,
      })
    );

    const newServer = server.catch((e) => {
      if (dev) console.error(e);
      toast.error("Something went wrong while subscribing to this thread.", {
        description: "Please try again.",
      });
    });

    return { client, server: newServer };
  };

  unsubscribe = () => {
    const commentId = this.#commentId;

    const { client, server } = this.#z.mutate(
      mutators.comment.subscribeThread({
        commentId,
        id: createId(),
        receiveNotifications: false,
      })
    );

    const newServer = server.catch((e) => {
      if (dev) console.error(e);
      toast.error("Something went wrong while unsubscribing from this thread.", {
        description: "Please try again.",
      });
    });

    return { client, server: newServer };
  };

  toggle = () => {
    if (this.isSubscribed) {
      return this.unsubscribe();
    } else {
      return this.subscribe();
    }
  };
}

export const useCommentSubscription = (options: () => UseCommentSubscriptionOptions) =>
  new CommentSubscriptionStore(options);
