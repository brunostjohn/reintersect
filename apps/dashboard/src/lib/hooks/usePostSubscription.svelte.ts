import type { MutatorResultDetails } from "@reintersect/database/zero";
import { createId } from "@paralleldrive/cuid2";
import { mutators, queries, type Schema } from "@reintersect/zero";
import { toast } from "svelte-sonner";
import { useZero, useZeroQuery, type Z } from "$lib/components/zero";
import { dev, invariant } from "$lib/utils";

interface UsePostSubscriptionOptions {
  postId: string;
  subscriber?: { receiveNotifications?: boolean | null } | null;
}

interface SubscriptionMutationResults {
  client: Promise<MutatorResultDetails>;
  server: Promise<MutatorResultDetails>;
}

type SubscriptionAction = "subscribing to" | "unsubscribing from";

class PostSubscriptionStore {
  #postId;
  #hasBeenSubscribed = $state(false);
  #z: Z<Schema>;
  #subscriptionQuery;
  #seededSubscriber;

  constructor(options: () => UsePostSubscriptionOptions) {
    this.#z = useZero();
    this.#postId = $derived(options().postId);
    invariant(this.#postId, "Post ID is required");

    this.#seededSubscriber = $derived(options().subscriber);
    this.#subscriptionQuery =
      options().subscriber === undefined
        ? useZeroQuery(() => queries.posts.isSubscribed({ postId: this.#postId }))
        : undefined;
    this.#hasBeenSubscribed = this.isSubscribed;

    $effect(() => {
      if (this.isSubscribed) this.#hasBeenSubscribed = true;
    });
  }

  get isSubscribed() {
    if (this.#subscriptionQuery === undefined) {
      return this.#seededSubscriber?.receiveNotifications ?? false;
    }

    return this.#subscriptionQuery.current?.receiveNotifications ?? false;
  }

  get hasBeenSubscribed() {
    return this.#hasBeenSubscribed;
  }

  #handleMutationResults(
    { client, server }: SubscriptionMutationResults,
    action: SubscriptionAction,
  ) {
    let hasReportedError = false;

    const reportError = (error: unknown) => {
      if (hasReportedError) return;

      hasReportedError = true;
      if (dev) console.error(error);
      toast.error(`Something went wrong while ${action} this conversation.`, {
        description: "Please try again.",
      });
    };

    const handleResult = (result: MutatorResultDetails) => {
      if (result.type === "error") reportError(result.error);
      return result;
    };

    return {
      client: client.then(handleResult).catch(reportError),
      server: server.then(handleResult).catch(reportError),
    };
  }

  subscribe = () => {
    const postId = this.#postId;

    const { client, server } = this.#z.mutate(
      mutators.post.subscribeComments({
        postId,
        id: createId(),
        receiveNotifications: true,
      }),
    );

    return this.#handleMutationResults({ client, server }, "subscribing to");
  };

  unsubscribe = () => {
    const postId = this.#postId;

    const { client, server } = this.#z.mutate(
      mutators.post.subscribeComments({
        postId,
        id: createId(),
        receiveNotifications: false,
      }),
    );

    return this.#handleMutationResults({ client, server }, "unsubscribing from");
  };

  toggle = () => {
    if (this.isSubscribed) {
      return this.unsubscribe();
    }
    return this.subscribe();
  };
}

export const usePostSubscription = (options: () => UsePostSubscriptionOptions) =>
  new PostSubscriptionStore(options);
