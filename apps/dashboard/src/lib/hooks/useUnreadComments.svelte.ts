// @ts-nocheck
// TODO: FIX HIM

import type { queries } from "@reintersect/backend/zero";
import type { QueryResultType } from "@reintersect/database/zero";
import { Array, Option, pipe, Record } from "effect";
import { useAuthContext } from "$lib/components/authGuard/context";

interface UseUnreadCommentsOptions {
  post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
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
    this.unreadCount = $derived(this.#computeUnreadCount());
  }

  #computeUnreadCount() {
    if (!this.#post.subscribers?.lastSeenReplyTime) return 0;

    const [parentComments, childComments] = pipe(
      this.#post.replies,
      Array.partition((comment) => !!comment.repliesToId),
    );

    const childrenByParentId = pipe(
      childComments,
      Array.groupBy((comment) => comment.repliesToId!),
    );

    const unreadParentComments = pipe(
      parentComments,
      Array.filter(
        (comment) =>
          comment.authorId !== this.#auth.memberId &&
          comment.createdAt > (this.#post.subscribers?.lastSeenReplyTime ?? 0),
      ),
      Array.length,
    );

    const unreadChildComments = pipe(
      parentComments,
      Array.flatMap((parent) =>
        Array.filter(
          Record.get(childrenByParentId, parent.id).pipe(Option.getOrElse(() => [])),
          (child) =>
            child.authorId !== this.#auth.memberId &&
            child.createdAt > (parent.subscribers?.lastSeenSubreplyTime ?? 0),
        ),
      ),
      Array.length,
    );

    return unreadParentComments + unreadChildComments;
  }
}

export const useUnreadComments = (options: () => UseUnreadCommentsOptions) =>
  new UnreadCommentsStore(options);
