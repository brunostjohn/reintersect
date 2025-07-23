import { queries, type InferOutput } from "$lib/backendClient";
import type { SessionStore } from "$lib/hooks";
import type { InfiniteData, QueryClient } from "@tanstack/svelte-query";

export const optimisticRevertCommentReactionInfinite = (
  emoji: string,
  queryClient: QueryClient,
  session: SessionStore,
  teamSlug: string,
  postId: string,
  commentId: string
) => {
  const queryKey = queries
    .team({ slug: teamSlug })
    .messageBoardPost({ postId })
    .infiniteComments.get.infiniteQueryOptions({ query: { limit: 50 } }).queryKey;

  queryClient.setQueryData<
    InfiniteData<
      InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["infiniteComments"]["get"]
    >
  >(queryKey, (old) => {
    if (!old) return old;

    const reactionExists = old.pages.some((page) =>
      page.comments.some(
        (comment) => comment.id === commentId && comment.reactions.some((r) => r.emoji === emoji)
      )
    );

    if (!reactionExists) {
      return old;
    }

    return {
      ...old,
      pages: old.pages.map((page) => ({
        ...page,
        comments: page.comments.map((comment) =>
          comment.id === commentId
            ? {
                ...comment,
                reactions: comment.reactions
                  .map((r) =>
                    r.emoji === emoji
                      ? {
                          ...r,
                          count: r.count - 1,
                          users: r.users?.filter((u) => u.id !== session.user?.id),
                        }
                      : r
                  )
                  .filter((r) => (r.users?.length ?? 0) !== 0),
              }
            : comment
        ),
      })),
    };
  });
};

export const optimisticCommentReactionInfinite = (
  emoji: string,
  queryClient: QueryClient,
  session: SessionStore,
  teamSlug: string,
  postId: string,
  commentId: string
) => {
  const queryKey = queries
    .team({ slug: teamSlug })
    .messageBoardPost({ postId })
    .infiniteComments.get.infiniteQueryOptions({ query: { limit: 50 } }).queryKey;

  queryClient.setQueryData<
    InfiniteData<
      InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["infiniteComments"]["get"]
    >
  >(queryKey, (old) => {
    if (!old) return old;

    const reactionExists = old.pages.some((page) =>
      page.comments.some(
        (comment) => comment.id === commentId && comment.reactions.some((r) => r.emoji === emoji)
      )
    );

    if (!reactionExists) {
      return {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          comments: page.comments.map((comment) =>
            comment.id === commentId
              ? {
                  ...comment,
                  reactions: [
                    ...(comment.reactions ?? []),
                    { emoji, users: [session.user], count: 1 },
                  ],
                }
              : comment
          ),
        })),
      };
    }

    return {
      ...old,
      pages: old.pages.map((page) => ({
        ...page,
        comments: page.comments.map((comment) =>
          comment.id === commentId
            ? {
                ...comment,
                reactions: comment.reactions.map((r) =>
                  r.emoji === emoji
                    ? { ...r, count: r.count + 1, users: [...(r.users ?? []), session.user] }
                    : r
                ),
              }
            : comment
        ),
      })),
    };
  });
};
