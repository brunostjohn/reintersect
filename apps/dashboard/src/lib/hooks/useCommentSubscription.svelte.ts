import type { MutatorResultDetails } from "@reintersect/database/zero";
import { createId } from "@paralleldrive/cuid2";
import { mutators, type Schema } from "@reintersect/zero";
import { toast } from "svelte-sonner";
import { useCommentSubscriptionState } from "$lib/components/teams/postView/commentSubscriptionState.svelte";
import { useZero, type Z } from "$lib/components/zero";
import { dev, invariant } from "$lib/utils";

interface UseCommentSubscriptionOptions {
  commentId: string;
}

interface SubscriptionMutationResults {
  client: Promise<MutatorResultDetails>;
  server: Promise<MutatorResultDetails>;
}

type SubscriptionAction = "subscribing to" | "unsubscribing from";

class CommentSubscriptionStore {
  #commentId;
  #hasBeenSubscribed = $state(false);
  #z: Z<Schema>;
  #subscriptionState;

  constructor(options: () => UseCommentSubscriptionOptions) {
    this.#z = useZero();
    this.#subscriptionState = useCommentSubscriptionState();
    this.#commentId = $derived(options().commentId);
    invariant(this.#commentId, "Comment ID is required");

    this.#hasBeenSubscribed = this.isSubscribed;

    $effect(() => {
      if (this.isSubscribed) this.#hasBeenSubscribed = true;
    });
  }

  get isSubscribed() {
    return this.#subscriptionState?.isSubscribedToThread(this.#commentId) ?? false;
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
      toast.error(`Something went wrong while ${action} this thread.`, {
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
    const commentId = this.#commentId;

    const { client, server } = this.#z.mutate(
      mutators.comment.subscribeThread({
        commentId,
        id: createId(),
        receiveNotifications: true,
      }),
    );

    return this.#handleMutationResults({ client, server }, "subscribing to");
  };

  unsubscribe = () => {
    const commentId = this.#commentId;

    const { client, server } = this.#z.mutate(
      mutators.comment.subscribeThread({
        commentId,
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

export const useCommentSubscription = (options: () => UseCommentSubscriptionOptions) =>
  new CommentSubscriptionStore(options);
