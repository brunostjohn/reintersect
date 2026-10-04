import type { Config } from "@sveltejs/adapter-vercel";
import type { PageLoad } from "./$types";
import { viewerCircleQuery, viewerConversationsQuery } from "@reintersect/connect-svelte/queries";
import { settledViewerFailure, viewerPageHeaders } from "$lib/connectViewer/status";
import { backendUrlFor } from "$lib/serviceOrigins";

export const config = { isr: false } satisfies Config;

export const load: PageLoad = async ({ fetch, parent, params, url, setHeaders }) => {
  const { queryClient } = await parent();

  const { connectionId, key } = params;
  const backendUrl = backendUrlFor(url);
  const endpoint = { backendUrl, fetch, connectionId, key };
  const circle = viewerCircleQuery(endpoint);
  const conversations = viewerConversationsQuery({ ...endpoint, around: null });

  await Promise.all([
    queryClient.prefetchQuery({ ...circle, retry: false }),
    queryClient.prefetchInfiniteQuery({ ...conversations, retry: false }),
  ]);

  setHeaders(
    viewerPageHeaders(
      settledViewerFailure({ queryClient, queryKeys: [circle.queryKey, conversations.queryKey] }),
    ),
  );

  return { backendUrl, connectionId, key };
};
