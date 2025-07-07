import { createMutation, type InfiniteData, type QueryClient } from "@tanstack/svelte-query";
import { toast } from "svelte-sonner";
import { edenRaw, queries, type InferInput, type InferOutput } from "$lib/backendClient";
import { dev } from "$app/environment";

export const createCommentMutation = (
  queryClient: QueryClient,
  vals: () => { postId: string; teamSlug: string },
  onMutate?: () => void
) =>
  createMutation<
    InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["comment"]["post"],
    Error,
    InferInput["team"][":slug"]["messageBoardPost"][":postId"]["comment"]["post"]["body"]
  >({
    mutationKey: ["messageBoardPost", "post", "comment", "create", vals().teamSlug, vals().postId],
    mutationFn: async ({ content }) => {
      const { data, error } = await edenRaw
        .team({ slug: vals().teamSlug })
        .messageBoardPost({ postId: vals().postId })
        .comment.post({
          content,
        });

      if (error) {
        throw error as unknown as Error;
      }

      return data;
    },
    onMutate: async ({ content }) => {
      queryClient.setQueryData<
        InfiniteData<
          InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["infiniteComments"]["get"]
        >
      >(
        queries
          .team({ slug: vals().teamSlug })
          .messageBoardPost({ postId: vals().postId })
          .infiniteComments.get.queryOptions({
            query: {
              limit: 50,
            },
          }).queryKey,
        (data) => {
          if (!data) return data;

          const newComment = {
            id: "PENDING_COMMENT_ID",
            content,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            isPending: true,
            author: {
              user: {
                id: "PENDING_USER_ID",
                firstName: "Pending",
                lastName: "User",
              },
            },
          } as unknown as InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["infiniteComments"]["get"]["comments"][number];

          if (data?.pages?.[0]?.comments.length === 50) {
            return {
              pages: [
                {
                  nextCursor: undefined,
                  comments: [newComment, ...data.pages[0].comments],
                },
                ...data.pages,
              ],
              pageParams: [undefined, ...data.pageParams],
            };
          }

          return {
            pages: [
              {
                nextCursor: data.pages[0].nextCursor,
                comments: [newComment, ...data.pages[0].comments],
              },
              ...data.pages.slice(1),
            ],
            pageParams: [undefined, ...data.pageParams.slice(1)],
          };
        }
      );

      onMutate?.();
    },
    onError: async (error) => {
      queryClient.setQueryData<
        InfiniteData<
          InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["infiniteComments"]["get"]
        >
      >(
        queries
          .team({ slug: vals().teamSlug })
          .messageBoardPost({ postId: vals().postId })
          .infiniteComments.get.queryOptions({
            query: {
              limit: 50,
            },
          }).queryKey,
        (data) => {
          if (!data) return data;

          return {
            pages: data?.pages?.map((page) => ({
              ...page,
              comments: page.comments.filter((comment) => comment.id !== "PENDING_COMMENT_ID"),
            })),
            pageParams: data?.pageParams,
          };
        }
      );
      toast.error("Failed to create comment", {
        description: dev ? error.message : undefined,
      });
    },
    onSuccess: async (newComment) => {
      queryClient.setQueryData<
        InfiniteData<
          InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["infiniteComments"]["get"]
        >
      >(
        queries
          .team({ slug: vals().teamSlug })
          .messageBoardPost({ postId: vals().postId })
          .infiniteComments.get.queryOptions({
            query: {
              limit: 50,
            },
          }).queryKey,
        (data) => {
          if (!data) return data;

          return {
            pages: data?.pages?.map((page) => ({
              ...page,
              comments: page.comments.map((comment) => {
                if (comment.id === "PENDING_COMMENT_ID") {
                  return newComment;
                }
                return comment;
              }),
            })),
            pageParams: data?.pageParams,
          };
        }
      );
      queryClient.invalidateQueries({
        queryKey: queries
          .team({ slug: vals().teamSlug })
          .messageBoardPost({ postId: vals().postId })
          .get.queryOptions().queryKey,
      });
      queryClient.refetchQueries({
        queryKey: queries
          .team({ slug: vals().teamSlug })
          .messageBoardPost({ postId: vals().postId })
          .get.queryOptions().queryKey,
      });
    },
    onSettled: async () => {
      queryClient.invalidateQueries({
        queryKey: queries
          .team({ slug: vals().teamSlug })
          .messageBoardPost({ postId: vals().postId })
          .infiniteComments.get.queryOptions({
            query: {
              limit: 50,
            },
          }).queryKey,
      });
      queryClient.refetchQueries({
        queryKey: queries
          .team({ slug: vals().teamSlug })
          .messageBoardPost({ postId: vals().postId })
          .infiniteComments.get.queryOptions({
            query: {
              limit: 50,
            },
          }).queryKey,
      });
    },
  });
