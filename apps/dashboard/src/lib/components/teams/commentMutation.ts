import type { EdenTreatySvelteQueryUtils } from "@ap0nia/eden-svelte-query";
import { createMutation } from "@tanstack/svelte-query";
import { toast } from "svelte-sonner";
import type { App } from "@reintersect/backend";
import { edenMutate, type InferInput, type InferOutput } from "$lib/backendClient";
import { dev } from "$app/environment";

export const createCommentMutation = <A>(
  utils: EdenTreatySvelteQueryUtils<App, A>,
  vals: () => { postId: string; teamSlug: string },
  onMutate?: () => void
) =>
  createMutation<
    InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["comment"]["post"],
    Error,
    InferInput["team"][":slug"]["messageBoardPost"][":postId"]["comment"]["post"]["0"]
  >({
    mutationKey: ["messageBoardPost", "post", "comment", "create", vals().teamSlug, vals().postId],
    mutationFn: async ({ content }) => {
      const { data, error } = await edenMutate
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
      utils
        .team({ slug: vals().teamSlug })
        .messageBoardPost({ postId: vals().postId })
        // @ts-expect-error - badly typed
        .infiniteComments.get.setData({ limit: 50 }, (data) => {
          const oldData = data as unknown as {
            pages: { nextCursor: string; comments: { id: string }[] }[];
            pageParams: null[];
          };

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
          };

          if (oldData.pages?.[0]?.comments.length === 50) {
            return {
              pages: [
                {
                  nextCursor: null,
                  comments: [newComment, ...oldData.pages[0].comments],
                },
                ...oldData.pages,
              ],
              pageParams: [null, ...oldData.pageParams],
            };
          }

          return {
            pages: [
              {
                nextCursor: oldData.pages[0].nextCursor,
                comments: [newComment, ...oldData.pages[0].comments],
              },
              ...oldData.pages.slice(1),
            ],
            pageParams: [null, ...oldData.pageParams.slice(1)],
          };
        });

      onMutate?.();
    },
    onError: async (error) => {
      utils
        .team({ slug: vals().teamSlug })
        .messageBoardPost({ postId: vals().postId })
        // @ts-expect-error - badly typed
        .infiniteComments.get.setData({ limit: 50 }, (data) => {
          const oldData = data as unknown as {
            pages: { nextCursor: string; comments: { id: string }[] }[];
            pageParams: null[];
          };

          return {
            pages: oldData?.pages?.map((page) => ({
              ...page,
              comments: page.comments.filter((comment) => comment.id !== "PENDING_COMMENT_ID"),
            })),
            pageParams: oldData?.pageParams,
          };
        });
      toast.error("Failed to create comment", {
        description: dev ? error.message : undefined,
      });
    },
    onSuccess: async (newComment) => {
      utils
        .team({ slug: vals().teamSlug })
        .messageBoardPost({ postId: vals().postId })
        // @ts-expect-error - badly typed
        .infiniteComments.get.setData({ limit: 50 }, (data) => {
          const oldData = data as unknown as {
            pages: { nextCursor: string; comments: { id: string }[] }[];
            pageParams: null[];
          };
          return {
            pages: oldData?.pages?.map((page) => ({
              ...page,
              comments: page.comments.map((comment) => {
                if (comment.id === "PENDING_COMMENT_ID") {
                  return newComment;
                }
                return comment;
              }),
            })),
            pageParams: oldData?.pageParams,
          };
        });
      utils
        .team({ slug: vals().teamSlug })
        .messageBoardPost({ postId: vals().postId })
        .get.invalidate();
      utils
        .team({ slug: vals().teamSlug })
        .messageBoardPost({ postId: vals().postId })
        .get.refetch();
    },
    onSettled: async () => {
      utils
        .team({ slug: vals().teamSlug })
        .messageBoardPost({ postId: vals().postId })
        .infiniteComments.get.invalidate({
          limit: 50,
        });
      utils
        .team({ slug: vals().teamSlug })
        .messageBoardPost({ postId: vals().postId })
        .infiniteComments.get.refetch({
          limit: 50,
        });
    },
  });
