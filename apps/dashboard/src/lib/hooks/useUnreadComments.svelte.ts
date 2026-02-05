import { watch } from "runed";
import { queries } from "@reintersect/backend/zeroSchema";
import type { QueryResultType } from "@rocicorp/zero";

type PostType = NonNullable<QueryResultType<typeof queries.circles.postsInCircle>>[number];

class UnreadCommentsStore {
  #getPost: () => PostType;
  #comments;
  #subscribers;
  /**
   * The number of unread comments (parent replies + subreplies)
   */
  unreadCount = $state(0);

  constructor(getPost: () => PostType) {
    this.#getPost = getPost;
    this.#comments = $derived(this.#getPost().comments);
    this.#subscribers = $derived(this.#getPost().subscribers);
    watch([() => this.#comments, () => this.#subscribers], () => {
      this.#computeUnreadCount();
    });
  }

  #computeUnreadCount() {
    const post = this.#getPost();
    if (!post.comments) return;

    let newUnreadCount = 0;

    // Get parent comments (top-level replies that don't reply to another comment)
    const parentComments = post.comments.filter((comment) => !comment.repliesToId);

    // Build a map of parent comment id -> child comments (subreplies)
    const childrenByParentId: Record<string, (typeof post.comments)[number][]> = {};
    for (const comment of post.comments) {
      if (comment.repliesToId) {
        if (!childrenByParentId[comment.repliesToId]) {
          childrenByParentId[comment.repliesToId] = [];
        }
        childrenByParentId[comment.repliesToId].push(comment);
      }
    }

    // Count unread comments: child comments newer than the parent's lastSeenSubreplyTime
    for (const parent of parentComments) {
      // Check if parent comment itself is unread
      if (parent.createdAt > (post.subscribers?.lastSeenReplyTime ?? 0)) {
        newUnreadCount++;
      }

      const children = childrenByParentId[parent.id] || [];
      const subscriberEntry = parent.subscribers;
      const lastSeenTime = subscriberEntry?.lastSeenSubreplyTime ?? 0;

      for (const child of children) {
        // Unread if no lastSeenTime (never viewed) or child is newer than last seen
        if (!lastSeenTime || child.createdAt > lastSeenTime) {
          newUnreadCount++;
        }
      }
    }
    console.log("newUnreadCount", newUnreadCount);
    console.log("this.unreadCount", this.unreadCount);
    if (newUnreadCount !== this.unreadCount) {
      this.unreadCount = newUnreadCount;
    }
  }
}

export const useUnreadComments = (getPost: () => PostType) => new UnreadCommentsStore(getPost);
