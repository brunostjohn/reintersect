import { createId } from "@paralleldrive/cuid2";
import { mutators, queries, type Schema } from "@reintersect/zero";
import { resolveThreadNotificationMute } from "@reintersect/zero/mutations";
import { useCommentSubscriptionState } from "$lib/components/teams/postView/commentSubscriptionState.svelte";
import { useZero, useZeroQuery, type Z } from "$lib/components/zero";
import { invariant, standardErrorHandler } from "$lib/utils";

interface UseThreadNotificationMuteOptions {
  rootReplyId: string;
}

class ThreadNotificationMuteStore {
  #isPending = $state(false);
  #rootReplyId;
  #rootSubscriberQuery;
  #subscriptionState;
  #z: Z<Schema>;

  constructor(options: () => UseThreadNotificationMuteOptions) {
    this.#z = useZero();
    this.#subscriptionState = useCommentSubscriptionState();
    this.#rootReplyId = $derived(options().rootReplyId);
    invariant(this.#rootReplyId, "Root reply ID is required");
    this.#rootSubscriberQuery = useZeroQuery(() =>
      this.#subscriptionState?.threadSubscriber(this.#rootReplyId) === undefined
        ? queries.replies.threadNotificationMute({ rootReplyId: this.#rootReplyId })
        : undefined,
    );
  }

  #subscriber() {
    const sharedSubscriber = this.#subscriptionState?.threadSubscriber(this.#rootReplyId);
    return sharedSubscriber === undefined ? this.#rootSubscriberQuery.current : sharedSubscriber;
  }

  get isReady() {
    return (
      this.#subscriptionState?.threadSubscriber(this.#rootReplyId) !== undefined ||
      this.#rootSubscriberQuery.details?.type === "complete"
    );
  }

  get isMuted() {
    const subscriber = this.#subscriber();
    if (!subscriber) return false;

    return resolveThreadNotificationMute(subscriber);
  }

  get isPending() {
    return this.#isPending;
  }

  setMuted = async (notificationsMuted: boolean) => {
    if (!this.isReady || this.#isPending || notificationsMuted === this.isMuted) return false;

    try {
      this.#isPending = true;

      const { client, server } = this.#z.mutate(
        mutators.comment.setNotificationMute({
          commentId: this.#rootReplyId,
          id: createId(),
          notificationsMuted,
        }),
      );
      void server.then(
        (result) => {
          if (result.type === "error") {
            standardErrorHandler("Failed to update thread notifications", result.error);
          }
        },
        (error) => standardErrorHandler("Failed to update thread notifications", error),
      );

      const optimistic = await client.catch(() => ({ type: "error" as const }));
      return optimistic.type !== "error";
    } finally {
      this.#isPending = false;
    }
  };

  toggle = () => this.setMuted(!this.isMuted);
}

export const useThreadNotificationMute = (options: () => UseThreadNotificationMuteOptions) =>
  new ThreadNotificationMuteStore(options);
