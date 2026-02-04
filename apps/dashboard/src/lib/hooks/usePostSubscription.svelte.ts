import { queries, mutators } from "@reintersect/backend/zero";
import { createId } from "@paralleldrive/cuid2";
import { dev, invariant } from "$lib/utils";
import { toast } from "svelte-sonner";
import { useZero, useZeroQuery } from "$lib/components/zero";

interface UsePostSubscriptionOptions {
  postId: string;
}

class PostSubscriptionStore {
  #postId;
  #z;
  #subscriptionQuery;

  constructor(options: () => UsePostSubscriptionOptions) {
    this.#z = useZero();
    this.#postId = $derived(options().postId);
    invariant(this.#postId, "Post ID is required");

    this.#subscriptionQuery = useZeroQuery(() =>
      queries.posts.isSubscribed({ postId: this.#postId })
    );
  }

  get isSubscribed() {
    return this.#subscriptionQuery.current?.receiveNotifications ?? false;
  }

  subscribe = () => {
    const postId = this.#postId;

    const { client, server } = this.#z.mutate(
      mutators.post.subscribeComments({
        postId,
        id: createId(),
        receiveNotifications: true,
      })
    );

    const newServer = server.catch((e) => {
      if (dev) console.error(e);
      toast.error("Something went wrong while subscribing to this conversation.", {
        description: "Please try again.",
      });
    });

    return { client, server: newServer };
  };

  unsubscribe = () => {
    const postId = this.#postId;

    const { client, server } = this.#z.mutate(
      mutators.post.subscribeComments({
        postId,
        id: createId(),
        receiveNotifications: false,
      })
    );

    const newServer = server.catch((e) => {
      if (dev) console.error(e);
      toast.error("Something went wrong while unsubscribing from this conversation.", {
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

export const usePostSubscription = (options: () => UsePostSubscriptionOptions) =>
  new PostSubscriptionStore(options);
