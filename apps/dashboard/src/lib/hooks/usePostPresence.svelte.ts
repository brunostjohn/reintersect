import { useRealtimeActivity } from "$lib/realtimeActivity";
import { useAppStartup } from "$lib/stores/appStartup.svelte";

interface UsePostPresenceOptions {
  readonly viewing?: boolean;
}

type MaybePostId = string | null | undefined;

class PostPresenceHook {
  #getPostId: () => MaybePostId;
  #options: UsePostPresenceOptions;
  #store = useRealtimeActivity();
  #startup = useAppStartup();

  postId: MaybePostId;
  memberIds: string[];
  viewerCount: number;

  constructor(getPostId: () => MaybePostId, options: UsePostPresenceOptions = {}) {
    this.#getPostId = getPostId;
    this.#options = options;
    this.postId = $derived(this.#getPostId());
    this.memberIds = $derived(this.postId ? this.#store.getPostViewerMemberIds(this.postId) : []);
    this.viewerCount = $derived(this.memberIds.length);

    $effect(() => {
      const registeredPostId = this.postId;
      if (!registeredPostId) return;

      const unregisterObserved = this.#store.registerObservedPost(registeredPostId);
      const unregisterViewing =
        this.#options.viewing && !this.#startup?.pending
          ? this.#store.registerViewingPost(registeredPostId)
          : undefined;

      return () => {
        unregisterObserved();
        unregisterViewing?.();
      };
    });
  }
}

export const usePostPresence = (getPostId: () => MaybePostId, options?: UsePostPresenceOptions) =>
  new PostPresenceHook(getPostId, options);
