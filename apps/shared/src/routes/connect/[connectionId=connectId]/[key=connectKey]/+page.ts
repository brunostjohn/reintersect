import type { Config } from "@sveltejs/adapter-vercel";
import type { PageLoad } from "./$types";
import { viewerCircleQuery, viewerConversationsQuery } from "@reintersect/connect-svelte/queries";
import { connectViewerApiUrl } from "$lib/connectViewer/links";
import { settleViewerPage, showsViewerContent } from "$lib/connectViewer/status";
import { backendUrlFor, publicOrigin } from "$lib/serviceOrigins";

export const config = { isr: false } satisfies Config;

export const load: PageLoad = async ({ fetch, parent, params, url, setHeaders }) => {
  const { queryClient } = await parent();

  const { connectionId, key } = params;
  const backendUrl = backendUrlFor(url);
  const apiUrl = connectViewerApiUrl({ origin: publicOrigin(url), connectionId, key });
  const endpoint = { apiUrl, fetch, connectionId, key };
  const circle = viewerCircleQuery(endpoint);
  const conversations = viewerConversationsQuery({ ...endpoint, around: null });

  await Promise.all([
    queryClient.prefetchQuery({ ...circle, retry: false }),
    queryClient.prefetchInfiniteQuery({ ...conversations, retry: false }),
  ]);

  const failure = await settleViewerPage({
    queryClient,
    queryKeys: [circle.queryKey, conversations.queryKey],
    endpoint,
    setHeaders,
  });

  return { apiUrl, backendUrl, connectionId, key, viewerContent: showsViewerContent(failure) };
};
