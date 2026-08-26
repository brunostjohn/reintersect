import type {
  PostNotificationPreference,
  PostNotificationPreferenceAction,
} from "@reintersect/zero/mutations";
import { createId } from "@paralleldrive/cuid2";
import { mutators, type Schema } from "@reintersect/zero";
import { useCircleNotificationState } from "$lib/components/teams/circleNotificationState.svelte";
import { useZero, type Z } from "$lib/components/zero";
import { invariant, standardErrorHandler } from "$lib/utils";

interface PostNotificationSubscriber {
  notificationPreference: PostNotificationPreference | null;
  receiveNotifications: boolean;
}

interface UsePostNotificationPreferenceOptions {
  postId: string;
  subscriber: PostNotificationSubscriber | null;
}

class PostNotificationPreferenceStore {
  #isPending = $state(false);
  #circleNotificationState;
  #postId;
  #preference;
  #subscriber;
  #z: Z<Schema>;

  constructor(options: () => UsePostNotificationPreferenceOptions) {
    this.#z = useZero();
    this.#circleNotificationState = useCircleNotificationState();
    this.#postId = $derived(options().postId);
    invariant(this.#postId, "Post ID is required");

    this.#subscriber = $derived(options().subscriber);
    this.#preference = $derived.by<PostNotificationPreference>(() => {
      if (!this.#subscriber) return "default";
      return (
        this.#subscriber.notificationPreference ??
        (this.#subscriber.receiveNotifications ? "following" : "muted")
      );
    });
  }

  get preference() {
    return this.#preference;
  }

  get hasExplicitPreference() {
    return this.#preference !== "default";
  }

  get isReady() {
    return (
      this.hasExplicitPreference || this.#circleNotificationState.notificationMode !== undefined
    );
  }

  get isFollowing() {
    return this.preference === "following";
  }

  get isReceivingNotifications() {
    if (this.preference === "following") return true;
    if (this.preference === "muted") return false;
    return this.#circleNotificationState.notificationMode === "all";
  }

  get isMuted() {
    return this.preference === "muted";
  }

  get isPending() {
    return this.#isPending;
  }

  setPreference = async (notificationPreference: PostNotificationPreferenceAction) => {
    if (!this.isReady || this.#isPending || notificationPreference === this.preference)
      return false;

    try {
      this.#isPending = true;

      const { client, server } = this.#z.mutate(
        mutators.post.setNotificationPreference({
          postId: this.#postId,
          id: createId(),
          notificationPreference,
        }),
      );
      void server.then(
        (result) => {
          if (result.type === "error") {
            standardErrorHandler("Failed to update post notifications", result.error);
          }
        },
        (error) => standardErrorHandler("Failed to update post notifications", error),
      );

      const optimistic = await client.catch(() => ({ type: "error" as const }));
      return optimistic.type !== "error";
    } finally {
      this.#isPending = false;
    }
  };

  toggle = () => this.setPreference(this.isReceivingNotifications ? "muted" : "following");
}

export const usePostNotificationPreference = (
  options: () => UsePostNotificationPreferenceOptions,
) => new PostNotificationPreferenceStore(options);
