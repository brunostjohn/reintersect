import SuperJSON from "superjson";
import { edenRaw, queries, type InferOutput } from "$lib/backendClient";
import { useEdenWebSocket } from "./useEdenWebSocket.svelte";
import type { InfiniteData, QueryClient } from "@tanstack/svelte-query";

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
  const sub = edenRaw.team({ slug }).listenMessageBoardPost.subscribe();
  const handleMessage: Parameters<typeof sub.subscribe>[0] = async ({ data }) => {
    const { message } = data as { message: string };
    if (!(typeof message === "string")) return;
    const parsedData = SuperJSON.parse(message) as Message;
    await handler(parsedData);
  };
  const s = sub.subscribe(handleMessage);

  return () => s.close();
};

const handleNewTeamPost = async (
  { type, post }: Message,
  vals: () => { slug: string; queryClient: QueryClient; userId?: string }
) => {
  if (type !== "create") return;
  if (post?.author.user.id === vals().userId || post?.author.user.id === undefined) return;

  await vals().queryClient.cancelQueries({
    queryKey: queries
      .team({ slug: vals().slug })
      .infiniteMessageBoardPost.get.infiniteQueryOptions({
        query: { limit: 10 },
      }).queryKey,
  });

  vals().queryClient.setQueryData<
    InfiniteData<InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]>
  >(
    queries.team({ slug: vals().slug }).infiniteMessageBoardPost.get.infiniteQueryOptions({
      query: { limit: 10 },
    }).queryKey,
    (data) => {
      if (!data) return data;

      return {
        pages: [{ posts: [post], nextCursor: post.id }, ...data.pages],
        pageParams: [null, ...data.pageParams],
      };
    }
  );
  await vals().queryClient.invalidateQueries({
    queryKey: queries
      .team({ slug: vals().slug })
      .infiniteMessageBoardPost.get.infiniteQueryOptions({
        query: { limit: 10 },
      }).queryKey,
  });
  await vals().queryClient.refetchQueries({
    queryKey: queries
      .team({ slug: vals().slug })
      .infiniteMessageBoardPost.get.infiniteQueryOptions({
        query: { limit: 10 },
      }).queryKey,
  });
};

const handleDeleteTeamPost = (
  { type, postId }: Message,
  vals: () => { slug: string; queryClient: QueryClient; userId?: string }
) => {
  if (type !== "delete") return;

  vals().queryClient.cancelQueries({
    queryKey: queries
      .team({ slug: vals().slug })
      .infiniteMessageBoardPost.get.infiniteQueryOptions({
        query: { limit: 10 },
      }).queryKey,
  });
  vals().queryClient.setQueryData<
    InfiniteData<InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]>
  >(
    queries.team({ slug: vals().slug }).infiniteMessageBoardPost.get.infiniteQueryOptions({
      query: { limit: 10 },
    }).queryKey,
    (data) => {
      if (!data) return data;

      const newPages = [];

      for (const page of data.pages) {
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
        ...data,
        pages: newPages,
      };
    }
  );
  vals().queryClient.invalidateQueries({
    queryKey: queries
      .team({ slug: vals().slug })
      .infiniteMessageBoardPost.get.infiniteQueryOptions({
        query: { limit: 10 },
      }).queryKey,
  });
  vals().queryClient.refetchQueries({
    queryKey: queries
      .team({ slug: vals().slug })
      .infiniteMessageBoardPost.get.infiniteQueryOptions({
        query: { limit: 10 },
      }).queryKey,
  });
};

const handleUpdateTeamPost = (
  { type, post }: Message,
  vals: () => { slug: string; queryClient: QueryClient; userId?: string }
) => {
  if (type !== "update") return;

  vals().queryClient.cancelQueries({
    queryKey: queries
      .team({ slug: vals().slug })
      .infiniteMessageBoardPost.get.infiniteQueryOptions({
        query: { limit: 10 },
      }).queryKey,
  });
  vals().queryClient.setQueryData<
    InfiniteData<InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]>
  >(
    queries.team({ slug: vals().slug }).infiniteMessageBoardPost.get.infiniteQueryOptions({
      query: { limit: 10 },
    }).queryKey,
    (data) => {
      if (!data) return data;

      const newPages = data.pages.map((page) => {
        const newPosts = page.posts.map((oldPost) => {
          if (oldPost.id === post.id) return post;
          return oldPost;
        });
        return { ...page, posts: newPosts };
      });
      return { ...data, pages: newPages };
    }
  );
  vals().queryClient.invalidateQueries({
    queryKey: queries
      .team({ slug: vals().slug })
      .infiniteMessageBoardPost.get.infiniteQueryOptions({
        query: { limit: 10 },
      }).queryKey,
  });
  vals().queryClient.refetchQueries({
    queryKey: queries
      .team({ slug: vals().slug })
      .infiniteMessageBoardPost.get.infiniteQueryOptions({
        query: { limit: 10 },
      }).queryKey,
  });
};

export const useNewTeamPost = (
  vals: () => { slug: string; queryClient: QueryClient; userId?: string }
) => {
  useEdenWebSocket(
    () => edenRaw.team({ slug: vals().slug }).listenMessageBoardPost.subscribe,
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
