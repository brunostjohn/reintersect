import { createMutation } from "@tanstack/svelte-query";
import { toast } from "svelte-sonner";
import { captureException } from "@sentry/sveltekit";
import { edenRaw, queries, type InferOutput } from "$lib/backendClient";
import type { InfiniteData, QueryClient } from "@tanstack/svelte-query";
import { reactiveQueryArgs } from "$lib/hooks";
import { dev } from "$app/environment";

export const createDeletePostMutation = (
  queryClient: QueryClient,
  vals: () => { teamSlug: string; postId: string },
  onSuccess: () => void
) =>
  createMutation<
    InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["delete"],
    Error,
    void
  >(
    reactiveQueryArgs(() => ({
      mutationKey: ["messageBoardPost", "post", "delete", vals().teamSlug, vals().postId],
      mutationFn: async () => {
        const { data, error } = await edenRaw
          .team({ slug: vals().teamSlug })
          .messageBoardPost({ postId: vals().postId })
          .delete(
            {},
            {
              headers: {
                transformed: true,
              },
            }
          );

        if (error) {
          throw error;
        }

        return data;
      },
      onSuccess: () => {
        queryClient.cancelQueries({
          queryKey: queries
            .team({ slug: vals().teamSlug })
            .infiniteMessageBoardPost.get.infiniteQueryOptions({
              query: {
                limit: 10,
              },
            }).queryKey,
        });
        queryClient.setQueryData<
          InfiniteData<InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]>
        >(
          queries
            .team({ slug: vals().teamSlug })
            .infiniteMessageBoardPost.get.infiniteQueryOptions({
              query: {
                limit: 10,
              },
            }).queryKey,
          (data) => {
            if (!data) return data;

            const newPages = [];

            for (const page of data.pages) {
              const newPosts = page.posts.filter((post) => post.id !== vals().postId);

              if (page.nextCursor === vals().postId && page.posts.length > 1) {
                newPages.push({ ...page, nextCursor: page.posts[page.posts.length - 1].id });

                continue;
              }

              if (newPosts.length > 0) {
                newPages.push({ ...page, posts: newPosts });
              }
            }

            return {
              ...data,
              pages: newPages,
            };
          }
        );

        queryClient.invalidateQueries({
          queryKey: queries
            .team({ slug: vals().teamSlug })
            .infiniteMessageBoardPost.get.infiniteQueryOptions({
              query: {
                limit: 10,
              },
            }).queryKey,
        });
        queryClient.refetchQueries({
          queryKey: queries
            .team({ slug: vals().teamSlug })
            .infiniteMessageBoardPost.get.infiniteQueryOptions({
              query: {
                limit: 10,
              },
            }).queryKey,
        });
        onSuccess();
        toast.success("Post deleted successfully!");
      },
      onError: (e) => {
        toast.error("Failed to delete post!", {
          description: dev ? e.message : "Please try again later.",
        });
        captureException(e);
      },
    }))
  );
