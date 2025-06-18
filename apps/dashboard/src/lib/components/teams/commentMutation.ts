import type { EdenTreatySvelteQueryUtils } from "@ap0nia/eden-svelte-query";
import { createMutation } from "@tanstack/svelte-query";
import { toast } from "svelte-sonner";
import type { App } from "@/app";
import { edenMutate, type InferInput, type InferOutput } from "$lib/backendClient";
import { dev } from "$app/environment";

export const createCommentMutation = <A>(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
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
        // eslint-disable-next-line no-throw-literal
        throw error as unknown as Error;
      }

      return data;
    },
    onMutate: async () => {
      // optimistic update
      onMutate?.();
    },
    onError: async (error) => {
      // revert optimistic update
      toast.error("Failed to create comment", {
        description: dev ? error.message : undefined,
      });
    },
    onSuccess: async () => {
      // refetch
    },
    onSettled: async () => {
      // invalidate comment query
    },
  });
