import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { useZero } from "$lib/components/zero";
import { standardErrorHandler } from "$lib/utils";

interface UsePostReadStateOptions {
  currentActivityId: string | null;
  isUnread: boolean;
  onMarkRead: () => void;
  postId: string;
}

class PostReadState {
  #options: UsePostReadStateOptions;
  #z = useZero();

  constructor(options: () => UsePostReadStateOptions) {
    this.#options = $derived(options());
  }

  get canToggle() {
    return !this.#options.isUnread || this.#options.currentActivityId !== null;
  }

  get isUnread() {
    return this.#options.isUnread;
  }

  markRead = () => {
    const { currentActivityId, onMarkRead, postId } = this.#options;
    if (currentActivityId === null) return;

    const { server } = this.#z.mutate(
      mutators.post.clearUnreadActivity({
        id: createId(),
        postId,
        throughActivityId: currentActivityId,
      }),
    );
    void server.then(
      (result) => {
        if (result.type === "error") {
          standardErrorHandler("Failed to mark post as read", result.error);
        }
      },
      (error) => standardErrorHandler("Failed to mark post as read", error),
    );

    onMarkRead();
  };

  markUnread = () => {
    const { postId } = this.#options;
    const { server } = this.#z.mutate(mutators.post.markUnreadActivity({ id: createId(), postId }));
    void server.then(
      (result) => {
        if (result.type === "error") {
          standardErrorHandler("Failed to mark post activity as unread", result.error);
        }
      },
      (error) => standardErrorHandler("Failed to mark post activity as unread", error),
    );
  };

  toggle = () => {
    if (!this.canToggle) return;

    if (this.isUnread) {
      this.markRead();
      return;
    }

    this.markUnread();
  };
}

export const usePostReadState = (options: () => UsePostReadStateOptions) =>
  new PostReadState(options);
