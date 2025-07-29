import { createMutation, QueryClient, type InfiniteData } from "@tanstack/svelte-query";
import { captureException } from "@sentry/sveltekit";
import { toast } from "svelte-sonner";
import { produce } from "immer";
import { queries, type InferOutput } from "$lib/backendClient";
import { reactiveQueryArgs } from "$lib/hooks";
import { dev } from "$app/environment";
import type { JSONContent } from "@tiptap/core";

export const createPostMutation = (
  queryClient: QueryClient,
  vals: () => { teamSlug: string; onPosted: (postId: string) => void }
) =>
  createMutation<
    InferOutput["team"][":slug"]["messageBoardPost"]["post"],
    Error,
    { title: JSONContent; content: JSONContent }
  >(
    reactiveQueryArgs(() => ({
      key: ["messageBoardPost", "post", "create", vals().teamSlug],
      mutationFn: queries.team({ slug: vals().teamSlug }).messageBoardPost.post.mutationOptions()
        .mutationFn,
      onSettled: async (newData, error) => {},
      onSuccess: async (newData) => {
        queryClient.setQueryData<
          InfiniteData<InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]>
        >(
          queries
            .team({ slug: vals().teamSlug })
            .infiniteMessageBoardPost.get.infiniteQueryOptions({ query: { limit: 10 } }).queryKey,
          (data) => {
            if (!data) return data;

            const page = produce(data.pages[0], (draft) => {
              draft.posts = draft.posts.map((post) =>
                post.id === `PENDING_POST_ID` ? newData : post
              );
              draft.nextCursor = draft.posts[0]?.id;
            });

            return {
              pages: [page, ...data.pages.slice(1)],
              pageParams: [null, ...data.pageParams.slice(1)],
            };
          }
        );
        queryClient.setQueryData<
          InfiniteData<InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]>
        >(
          queries
            .team({ slug: vals().teamSlug })
            .infiniteMessageBoardPost.get.infiniteQueryOptions({ query: { limit: 10 } }).queryKey,
          (data) => {
            if (!data) return data;

            // swap out the pending post with the new post
            const page = produce(data.pages[0], (draft) => {
              draft.posts = draft.posts.map((post) =>
                post.id === `PENDING_POST_ID` ? newData : post
              );
              draft.nextCursor = draft.posts[0]?.id;
            });

            return {
              pages: [page, ...data.pages.slice(1)],
              pageParams: [null, ...data.pageParams.slice(1)],
            };
          }
        );

        queryClient.invalidateQueries({
          queryKey: queries
            .team({ slug: vals().teamSlug })
            .infiniteMessageBoardPost.get.queryOptions().queryKey,
        });
        queryClient.refetchQueries({
          queryKey: queries
            .team({ slug: vals().teamSlug })
            .infiniteMessageBoardPost.get.queryOptions().queryKey,
        });

        vals().onPosted(newData.id);
      },
      onError: async (error, { title, content }) => {
        if (dev) console.error(error);
        captureException(error);
        toast.error("Failed to create post", {
          description: dev ? (error as Error).message : "Please try again later",
        });

        queryClient.setQueryData<
          InfiniteData<InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]>
        >(
          queries
            .team({ slug: vals().teamSlug })
            .infiniteMessageBoardPost.get.infiniteQueryOptions({ query: { limit: 10 } }).queryKey,
          (data) => {
            if (!data) return data;

            const page = produce(data.pages[0], (draft) => {
              draft.posts = draft.posts.filter((post) => post.id !== "PENDING_POST_ID");
              draft.nextCursor = draft.posts[0]?.id;
            });

            return {
              pages: [page, ...data.pages.slice(1)],
              pageParams: [null, ...data.pageParams.slice(1)],
            };
          }
        );
      },
      onMutate: ({ title, content }) => {
        queryClient.cancelQueries({
          queryKey: queries
            .team({ slug: vals().teamSlug })
            .infiniteMessageBoardPost.get.queryOptions().queryKey,
        });

        queryClient.setQueryData<
          InfiniteData<InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]>
        >(
          queries
            .team({ slug: vals().teamSlug })
            .infiniteMessageBoardPost.get.infiniteQueryOptions({ query: { limit: 10 } }).queryKey,
          (data) => {
            if (!data) return data;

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
            } as unknown as InferOutput["team"][":slug"]["messageBoardPost"]["post"];

            if (data.pages?.[0]?.posts?.length === 10) {
              return {
                pages: [{ posts: [preNewPost], nextCursor: preNewPost.id }, ...data.pages],
                pageParams: [undefined, ...data.pageParams],
              };
            }

            const page = {
              posts: [preNewPost].concat(data?.pages?.[0]?.posts ?? []),
              nextCursor: preNewPost.id,
            };

            return {
              pages: [page, ...data.pages.slice(1)],
              pageParams: [undefined, ...data.pageParams.slice(1)],
            };
          }
        );
      },
    }))
  );
