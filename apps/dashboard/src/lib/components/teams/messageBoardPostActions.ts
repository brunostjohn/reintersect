import type { EdenTreatySvelteQueryUtils } from "@ap0nia/eden-svelte-query";
import { createMutation } from "@tanstack/svelte-query";
import { toast } from "svelte-sonner";
import { captureException } from "@sentry/sveltekit";
import type { App } from "@/app";
import { edenMutate, type InferOutput } from "$lib/backendClient";
import { reactiveQueryArgs } from "$lib/hooks";
import { dev } from "$app/environment";

export const createDeletePostMutation = <A>(
  utils: EdenTreatySvelteQueryUtils<App, A>,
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
        const { data, error } = await edenMutate
          .team({ slug: vals().teamSlug })
          .messageBoardPost({ postId: vals().postId })
          .delete({});

        if (error) {
          throw error;
        }

        return data;
      },
      onSuccess: () => {
        utils.team({ slug: vals().teamSlug }).infiniteMessageBoardPost.get.cancel({ limit: 10 });
        utils
          .team({ slug: vals().teamSlug })
          .infiniteMessageBoardPost.get.setData({ limit: 10 }, (data) => {
            if (!data) return data;
            const oldData = data as unknown as {
              pages: {
                posts: InferOutput["team"][":slug"]["messageBoardPost"]["post"][];
                nextCursor: string;
              }[];
              pageParams: { cursor: string }[];
            };

            const newPages = [];
            // eslint-disable-next-line no-restricted-syntax
            for (const page of oldData.pages) {
              const newPosts = page.posts.filter((post) => post.id !== vals().postId);

              if (page.nextCursor === vals().postId && page.posts.length > 1) {
                newPages.push({ ...page, nextCursor: page.posts[page.posts.length - 1].id });
                // eslint-disable-next-line no-continue
                continue;
              }

              if (newPosts.length > 0) {
                newPages.push({ ...page, posts: newPosts });
              }
            }

            return {
              ...oldData,
              pages: newPages,
            };
          });
        utils
          .team({ slug: vals().teamSlug })
          .infiniteMessageBoardPost.get.invalidate({ limit: 10 });
        utils.team({ slug: vals().teamSlug }).infiniteMessageBoardPost.get.refetch({ limit: 10 });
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
