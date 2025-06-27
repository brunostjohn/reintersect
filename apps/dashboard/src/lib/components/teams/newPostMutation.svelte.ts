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
      onSettled: async (newData, error) => {},
      onSuccess: async (newData) => {
        console.log("NEW DATA", newData);
        utils
          .team({ slug: vals().teamSlug })
          // @ts-expect-error - bad types
          .infiniteMessageBoardPost.get.setData({ limit: 10 }, (data) => {
            if (!data) return data;
            const oldData = data as unknown as {
              pages: {
                posts: InferOutput["team"][":slug"]["messageBoardPost"]["post"][];
                nextCursor: string;
              }[];
              pageParams: null[];
            };

            // swap out the pending post with the new post
            const page = produce(oldData.pages[0], (draft) => {
              draft.posts = draft.posts.map((post) =>
                post.id === `PENDING_POST_ID` ? newData : post
              );
              draft.nextCursor = draft.posts[0]?.id;
            });

            console.log("PAGE", page);

            return {
              pages: [page, ...oldData.pages.slice(1)],
              pageParams: [null, ...oldData.pageParams.slice(1)],
            };
          });

        utils
          .team({ slug: vals().teamSlug })
          .infiniteMessageBoardPost.get.invalidate({ limit: 10 });
        utils.team({ slug: vals().teamSlug }).infiniteMessageBoardPost.get.refetch({ limit: 10 });

        vals().onsubmit();
      },
      onError: async (error, { title, content }) => {
        console.error(error);
        captureException(error);
        toast.error("Failed to create post", {
          description: dev ? (error as Error).message : "Please try again later",
        });

        utils
          .team({ slug: vals().teamSlug })
          .infiniteMessageBoardPost.get.setData({ limit: 10 }, (data) => {
            if (!data) return data;
            const oldData = data as unknown as {
              pages: {
                posts: InferOutput["team"][":slug"]["messageBoardPost"]["post"][];
                nextCursor: string;
              }[];
              pageParams: null[];
            };

            const page = produce(oldData.pages[0], (draft) => {
              draft.posts = draft.posts.filter((post) => post.id !== "PENDING_POST_ID");
              draft.nextCursor = draft.posts[0]?.id;
            });

            return {
              pages: [page, ...oldData.pages.slice(1)],
              pageParams: [null, ...oldData.pageParams.slice(1)],
            };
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
              pages: {
                posts: InferOutput["team"][":slug"]["messageBoardPost"]["post"][];
                nextCursor: string;
              }[];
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

            if (oldData.pages?.[0]?.posts?.length === 10) {
              return {
                pages: [{ posts: [newPost], nextCursor: newPost.id }, ...oldData.pages],
                pageParams: [null, ...oldData.pageParams],
              };
            }

            const page = {
              posts: [newPost].concat(oldData?.pages?.[0]?.posts ?? []),
              nextCursor: newPost.id,
            };

            return {
              pages: [page, ...oldData.pages.slice(1)],
              pageParams: [null, ...oldData.pageParams.slice(1)],
            };
          });
      },
    }))
  );
