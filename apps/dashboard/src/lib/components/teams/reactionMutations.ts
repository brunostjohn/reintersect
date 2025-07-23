import { queries, type InferOutput } from "$lib/backendClient";
import type { SessionStore } from "$lib/hooks";
import type { InfiniteData, QueryClient } from "@tanstack/svelte-query";

export const optimisticRevertReactionInfinite = (
  emoji: string,
  queryClient: QueryClient,
  session: SessionStore,
  teamSlug: string,
  postId: string
) => {
  const queryKey = queries
    .team({ slug: teamSlug })
    .infiniteMessageBoardPost.get.infiniteQueryOptions({ query: { limit: 10 } }).queryKey;
  queryClient.setQueryData<
    InfiniteData<InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]>
  >(queryKey, (old) => {
    if (!old) return old;

    const newReactions = old.pages.map((page) => ({
      ...page,
      posts: page.posts.map((post) =>
        post.id === postId
          ? {
              ...post,
              reactions: post.reactions
                .map((r) =>
                  r.emoji === emoji
                    ? {
                        ...r,
                        _count: {
                          emoji: r._count.emoji - 1,
                        },
                        users:
                          r.users?.filter((u) => u.createdByMember.user.id !== session.user?.id) ??
                          [],
                      }
                    : r
                )
                .filter((r) => (r.users?.length ?? 0) !== 0),
            }
          : post
      ),
    }));

    return {
      ...old,
      pages: newReactions,
    };
  });
};

export const optimisticRevertReactionNonInfinite = (
  emoji: string,
  queryClient: QueryClient,
  session: SessionStore,
  teamSlug: string,
  postId: string
) => {
  const queryKey = queries
    .team({ slug: teamSlug })
    .messageBoardPost({ postId: postId })
    .get.queryOptions().queryKey;
  queryClient.setQueryData<InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["get"]>(
    queryKey,
    (old) => {
      if (!old) return old;

      const reaction = old.reactions.find((r) => r.emoji === emoji);

      if (!reaction) return old;

      const newReactions = old.reactions
        .map((r) =>
          r.emoji === emoji
            ? {
                ...r,
                _count: {
                  emoji: r._count.emoji - 1,
                },
                users: r.users?.filter((u) => u.createdByMember.user.id !== session.user?.id) ?? [],
              }
            : r
        )
        .filter((r) => (r.users?.length ?? 0) !== 0);

      return {
        ...old,
        reactions: newReactions,
      };
    }
  );
};

export const optimisticCreateReactionInfinite = (
  emoji: string,
  queryClient: QueryClient,
  session: SessionStore,
  teamSlug: string,
  postId: string
) => {
  const queryKey = queries
    .team({ slug: teamSlug })
    .infiniteMessageBoardPost.get.infiniteQueryOptions({ query: { limit: 10 } }).queryKey;

  queryClient.setQueryData<
    InfiniteData<InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]>
  >(queryKey, (old) => {
    if (!old) return old;

    const alreadyExists = old.pages.some((page) =>
      page.posts.find((post) => post.id === postId)?.reactions?.some((r) => r.emoji === emoji)
    );
    if (alreadyExists)
      return {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          posts: page.posts.map((post) =>
            post.id === postId
              ? {
                  ...post,
                  reactions: post.reactions.map((r) =>
                    r.emoji === emoji
                      ? {
                          ...r,
                          _count: {
                            emoji: r._count.emoji + 1,
                          },
                          users: [
                            ...(r.users ?? []),
                            {
                              createdByMember: {
                                user: {
                                  id: session.user?.id,
                                  firstName: session.user?.firstName,
                                  lastName: session.user?.lastName,
                                  image: session.user?.image,
                                },
                              },
                              emoji,
                            },
                          ],
                        }
                      : r
                  ),
                }
              : post
          ),
        })),
      };

    const withAddedReaction = old.pages.map((page) => ({
      ...page,
      posts: page.posts.map((post) =>
        post.id === postId
          ? {
              ...post,
              reactions: [
                ...(post.reactions ?? []),
                {
                  emoji,
                  _count: { emoji: 1 },
                  users: [
                    {
                      createdByMember: {
                        user: {
                          id: session.user?.id,
                          firstName: session.user?.firstName,
                          lastName: session.user?.lastName,
                          image: session.user?.image,
                        },
                        emoji,
                      },
                    },
                  ],
                },
              ],
            }
          : post
      ),
    }));

    return {
      ...old,
      pages: withAddedReaction,
    };
  });
};

export const optimisticCreateReactionNonInfinite = (
  emoji: string,
  queryClient: QueryClient,
  session: SessionStore,
  teamSlug: string,
  postId: string
) => {
  const queryKey = queries
    .team({ slug: teamSlug })
    .messageBoardPost({ postId: postId })
    .get.queryOptions().queryKey;
  queryClient.setQueryData<InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["get"]>(
    queryKey,
    (old) => {
      if (!old) return old;

      const reaction = old.reactions?.find((r) => r.emoji === emoji);

      if (!reaction) {
        const newReaction = {
          emoji,
          _count: {
            emoji: 1,
          },
          users: [
            {
              createdByMember: {
                user: {
                  id: session.user?.id,
                  firstName: session.user?.firstName,
                  lastName: session.user?.lastName,
                  image: session.user?.image,
                },
              },
              emoji,
            },
          ],
        };

        return {
          ...old,
          reactions: [...old.reactions, newReaction],
        };
      }

      if (
        old.reactions?.filter((r) =>
          r.users?.some((u) => u.createdByMember.user.id === session.user?.id)
        ).length > 0
      ) {
        return old;
      }

      const newReactions = old.reactions?.map((r) =>
        r.emoji === emoji
          ? {
              ...r,
              _count: {
                emoji: r._count.emoji + 1,
              },
              users: [
                ...(r.users ?? []),
                {
                  createdByMember: {
                    user: {
                      id: session.user?.id,
                      firstName: session.user?.firstName,
                      lastName: session.user?.lastName,
                      image: session.user?.image,
                    },
                  },
                  emoji,
                },
              ],
            }
          : r
      );

      return {
        ...old,
        reactions: newReactions,
      };
    }
  );
};
