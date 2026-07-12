import { useRealtimeActivity } from "$lib/realtimeActivity";

interface UsePostPresenceOptions {
  readonly viewing?: boolean;
}

type MaybePostId = string | null | undefined;

class PostPresenceHook {
  #getPostId: () => MaybePostId;
  #options: UsePostPresenceOptions;
  #store = useRealtimeActivity();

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
      const registeredPostId = this.#getPostId();
      if (!registeredPostId) return;

      const unregisterObserved = this.#store.registerObservedPost(registeredPostId);
      const unregisterViewing = this.#options.viewing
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
