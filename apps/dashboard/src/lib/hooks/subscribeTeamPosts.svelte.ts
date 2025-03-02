import SuperJSON from "superjson";
import { edenMutate, type InferOutput } from "$lib/backendClient";
import type { EdenTreatySvelteQueryUtils } from "@ap0nia/eden-svelte-query";
import type { App } from "@/app";

export const subscribeTeamPosts = (
  slug: string,
  handler: (
    data: InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["get"]
  ) => Promise<void>
) => {
  const sub = edenMutate.team({ slug }).listenMessageBoardPost.subscribe();
  const handleMessage: Parameters<typeof sub.subscribe>[0] = async ({ data }) => {
    const { message } = data as { message: string };
    if (!(typeof message === "string")) return;
    const parsedData = SuperJSON.parse(
      message
    ) as InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["get"];
    await handler(parsedData);
  };
  const s = sub.subscribe(handleMessage);

  return () => s.close();
};

export const useNewTeamPost = <T>(
  vals: () => { slug: string; utils: EdenTreatySvelteQueryUtils<App, T>; userId?: string }
) => {
  $effect(() =>
    subscribeTeamPosts(vals().slug, async (postData) => {
      if (postData.author.user.id === vals().userId) return;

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
              pages: [{ posts: [postData], nextCursor: postData.id }, ...queryData.pages],
              // @ts-expect-error - badly typed
              pageParams: [null, ...queryData.pageParams],
            };
          }
        );
      vals()
        .utils.team({ slug: vals().slug })
        .infiniteMessageBoardPost.get.invalidate({ limit: 10 });
      vals().utils.team({ slug: vals().slug }).infiniteMessageBoardPost.get.refetch({ limit: 10 });
    })
  );
};
