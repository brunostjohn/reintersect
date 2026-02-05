import { queries } from "@reintersect/backend/zeroSchema";
import type { QueryResultType } from "@rocicorp/zero";
import { useAuthContext } from "$lib/components/AuthGuard.svelte";

interface UseUnreadCommentsOptions {
  post: NonNullable<QueryResultType<typeof queries.circles.postsInCircle>>[number];
}

class UnreadCommentsStore {
  #getOptions: () => UseUnreadCommentsOptions;
  #post;
  #auth;
  unreadCount;

  constructor(options: () => UseUnreadCommentsOptions) {
    this.#getOptions = options;
    this.#post = $derived(this.#getOptions().post);
    this.#auth = useAuthContext();
    this.unreadCount = $derived.by(() => this.#computeUnreadCount() ?? 0);
  }

  #computeUnreadCount() {
    const start = performance.now();

    if (!this.#post.subscribers?.lastSeenReplyTime) return 0;

    // Get parent comments (top-level replies that don't reply to another comment)
    const parentComments = this.#post.comments.filter((comment) => !comment.repliesToId);

    // Build a map of parent comment id -> child comments (subreplies)
    const childrenByParentId: Record<string, any[]> = {};
    for (const comment of this.#post.comments) {
      if (comment.repliesToId) {
        if (!childrenByParentId[comment.repliesToId]) {
          childrenByParentId[comment.repliesToId] = [];
        }
        childrenByParentId[comment.repliesToId].push(comment);
      }
    }

    let newUnreadCount = parentComments.reduce((acc, comment) => {
      if (comment.authorId === this.#auth.userId) return acc;

      if (comment.createdAt > this.#post.subscribers.lastSeenReplyTime) {
        return acc + 1;
      }
      return acc;
    }, 0);

    // Count unread comments: child comments newer than the parent's lastSeenSubreplyTime
    for (const parent of parentComments) {
      for (const child of childrenByParentId[parent.id] || []) {
        if (child.authorId === this.#auth.userId) continue;
        if (child.createdAt > (parent.subscribers?.lastSeenSubreplyTime ?? 0)) {
          newUnreadCount++;
        }
      }
    }
    const end = performance.now();
    console.log("time taken in ms", end - start);
    return newUnreadCount;
  }
}

export const useUnreadComments = (options: () => UseUnreadCommentsOptions) =>
  new UnreadCommentsStore(options);
