/* eslint-disable no-param-reassign */
import { createMutation } from "@tanstack/svelte-query";
import type { JSONContent } from "@tiptap/core";
import { captureException } from "@sentry/sveltekit";
import { toast } from "svelte-sonner";
import type { EdenTreatySvelteQueryUtils } from "@ap0nia/eden-svelte-query";
import { produce } from "immer";
import { edenMutate, type InferOutput } from "$lib/backendClient";
import { reactiveQueryArgs } from "$lib/hooks";
import { dev } from "$app/environment";
import type { App } from "@/app";

export const createPostMutation = <A>(
  utils: EdenTreatySvelteQueryUtils<App, A>,
  vals: () => { teamSlug: string; onsubmit: () => void }
) =>
  createMutation<
    InferOutput["team"][":slug"]["messageBoardPost"]["post"],
    Error,
    { title: string; content: JSONContent }
  >(
    reactiveQueryArgs(() => ({
      mutationKey: ["messageBoardPost", "post", "create", vals().teamSlug],
      mutationFn: async ({ title, content }: { title: string; content: JSONContent }) => {
        const { data, error } = await edenMutate
          .team({ slug: vals().teamSlug })
          .messageBoardPost.post({
            title,
            content,
          });

        if (error) {
          throw error;
        }

        return data;
      },
      onSettled: async (newData, error) => {
        utils
          .team({ slug: vals().teamSlug })
          .infiniteMessageBoardPost.get.setData({ limit: 10 }, (data) => {
            if (!data) return data;

            const oldData = data as unknown as {
              pages: {
                nextCursor: string;
                posts: InferOutput["team"][":slug"]["messageBoardPost"]["post"][];
              }[];
              pageParams: null[];
            };
            if (error) {
              return {
                pages: produce($state.snapshot(oldData.pages), (draft) => draft.slice(1)),
                pageParams: produce($state.snapshot(oldData.pageParams), (draft) => draft.slice(1)),
              };
            }

            if (!newData) return oldData;

            return produce($state.snapshot(oldData), (draft) => {
              draft.pages[0].nextCursor = newData.id;
              draft.pages[0].posts.pop();
              draft.pages[0].posts.push(newData);
            });
          });
        utils
          .team({ slug: vals().teamSlug })
          .infiniteMessageBoardPost.get.invalidate({ limit: 10 });
        utils.team({ slug: vals().teamSlug }).infiniteMessageBoardPost.get.refetch({ limit: 10 });
      },
      onSuccess: async () => {
        vals().onsubmit();
      },
      onError: async (error) => {
        console.error(error);
        captureException(error);
        toast.error("Failed to create post", {
          description: dev ? (error as Error).message : "Please try again later",
        });

        utils
          .team({ slug: vals().teamSlug })
          .infiniteMessageBoardPost.get.setData({ limit: 10 }, (data) => {
            if (!data) return data;
            return produce($state.snapshot(data), (draft) => {
              draft.pages = draft.pages.slice(1);
              draft.pageParams = draft.pageParams.slice(1);
            });
          });
      },
      onMutate: ({ title, content }) => {
        utils.team({ slug: vals().teamSlug }).infiniteMessageBoardPost.get.cancel({ limit: 10 });

        utils
          .team({ slug: vals().teamSlug })
          // @ts-expect-error - bad types
          .infiniteMessageBoardPost.get.setData({ limit: 10 }, (data) => {
            if (!data) return data;
            const oldData = data as unknown as {
              pages: InferOutput["team"][":slug"]["messageBoardPost"]["post"][];
              pageParams: { cursor: string }[];
            };

            const preNewPost = {
              id: "PENDING_POST_ID",
              title,
              content,
              createdAt: new Date(),
              updatedAt: new Date(),
              pending: true,
              author: {
                user: {
                  id: "PENDING_USER_ID",
                },
              },
            };
            const newPost = preNewPost as Omit<typeof preNewPost, "pending">;

            return {
              pages: [{ posts: [newPost], nextCursor: newPost.id }, ...oldData.pages],
              pageParams: [null, ...oldData.pageParams],
            };
          });
      },
    }))
  );
