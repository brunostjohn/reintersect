import SuperJSON from "superjson";
import type { EdenTreatySvelteQueryUtils } from "@ap0nia/eden-svelte-query";
import { edenMutate, type InferOutput } from "$lib/backendClient";
import type { App } from "@/app";
import { useEdenWebSocket } from "./useEdenWebSocket.svelte";

interface BaseMessage {
  type: "create" | "update" | "delete";
  postId?: string;
  post?: InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["get"];
}

interface CreateMessage extends BaseMessage {
  type: "create";
  post: InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["get"];
}

interface UpdateMessage extends BaseMessage {
  type: "update";
  post: InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["get"];
}

interface DeleteMessage extends BaseMessage {
  type: "delete";
  postId: string;
}

export type Message = CreateMessage | UpdateMessage | DeleteMessage;

export const subscribeTeamPosts = (slug: string, handler: (data: Message) => Promise<void>) => {
  const sub = edenMutate.team({ slug }).listenMessageBoardPost.subscribe();
  const handleMessage: Parameters<typeof sub.subscribe>[0] = async ({ data }) => {
    const { message } = data as { message: string };
    if (!(typeof message === "string")) return;
    const parsedData = SuperJSON.parse(message) as Message;
    await handler(parsedData);
  };
  const s = sub.subscribe(handleMessage);

  return () => s.close();
};

const handleNewTeamPost = <T>(
  { type, post }: Message,
  vals: () => { slug: string; utils: EdenTreatySvelteQueryUtils<App, T>; userId?: string }
) => {
  if (type !== "create") return;
  if (post?.author.user.id === vals().userId || post?.author.user.id === undefined) return;

  vals().utils.team({ slug: vals().slug }).infiniteMessageBoardPost.get.cancel({ limit: 10 });
  vals()
    .utils.team({ slug: vals().slug })
    .infiniteMessageBoardPost.get.setData(
      { limit: 10 },
      // @ts-expect-error - badly typed
      (queryData) => {
        if (!queryData) return queryData;
        return {
          // @ts-expect-error - badly typed
          pages: [{ posts: [post], nextCursor: post.id }, ...queryData.pages],
          // @ts-expect-error - badly typed
          pageParams: [null, ...queryData.pageParams],
        };
      }
    );
  vals().utils.team({ slug: vals().slug }).infiniteMessageBoardPost.get.invalidate({ limit: 10 });
  vals().utils.team({ slug: vals().slug }).infiniteMessageBoardPost.get.refetch({ limit: 10 });
};

const handleDeleteTeamPost = <T>(
  { type, postId }: Message,
  vals: () => { slug: string; utils: EdenTreatySvelteQueryUtils<App, T>; userId?: string }
) => {
  if (type !== "delete") return;

  vals().utils.team({ slug: vals().slug }).infiniteMessageBoardPost.get.cancel({ limit: 10 });
  vals()
    .utils.team({ slug: vals().slug })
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

      for (const page of oldData.pages) {
        const newPosts = page.posts.filter((post) => post.id !== postId);

        if (page.nextCursor === postId && page.posts.length > 1) {
          newPages.push({ ...page, nextCursor: page.posts[page.posts.length - 1].id });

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
  vals().utils.team({ slug: vals().slug }).infiniteMessageBoardPost.get.invalidate({ limit: 10 });
  vals().utils.team({ slug: vals().slug }).infiniteMessageBoardPost.get.refetch({ limit: 10 });
};

const handleUpdateTeamPost = <T>(
  { type, post }: Message,
  vals: () => { slug: string; utils: EdenTreatySvelteQueryUtils<App, T>; userId?: string }
) => {
  if (type !== "update") return;
  if (post?.author.user.id === vals().userId || post?.author.user.id === undefined) return;

  vals().utils.team({ slug: vals().slug }).infiniteMessageBoardPost.get.cancel({ limit: 10 });
  vals()
    .utils.team({ slug: vals().slug })
    .infiniteMessageBoardPost.get.setData({ limit: 10 }, (data) => {
      if (!data) return data;
      const oldData = data as unknown as {
        pages: {
          posts: InferOutput["team"][":slug"]["messageBoardPost"]["post"][];
          nextCursor: string;
        }[];
        pageParams: { cursor: string }[];
      };
      const newPages = oldData.pages.map((page) => {
        const newPosts = page.posts.map((oldPost) => {
          if (oldPost.id === post.id) return post;
          return oldPost;
        });
        return { ...page, posts: newPosts };
      });
      return { ...oldData, pages: newPages };
    });
  vals().utils.team({ slug: vals().slug }).infiniteMessageBoardPost.get.invalidate({ limit: 10 });
  vals().utils.team({ slug: vals().slug }).infiniteMessageBoardPost.get.refetch({ limit: 10 });
};

export const useNewTeamPost = <T>(
  vals: () => { slug: string; utils: EdenTreatySvelteQueryUtils<App, T>; userId?: string }
) => {
  useEdenWebSocket(
    () => edenMutate.team({ slug: vals().slug }).listenMessageBoardPost.subscribe(),
    () => ({
      onMessage: async (_, { data }) => {
        const { message } = data as { message: string };
        if (!(typeof message === "string")) return;
        const parsedData = SuperJSON.parse(message) as Message;
        await handleNewTeamPost(parsedData, vals);
        await handleDeleteTeamPost(parsedData, vals);
        await handleUpdateTeamPost(parsedData, vals);
      },
    })
  );
};
