import type { ViewCircle } from "@reintersect/connect-svelte/types";
import type { Config } from "@sveltejs/adapter-vercel";
import type { PageLoad } from "./$types";
import { viewerCircleQuery, viewerConversationsQuery } from "@reintersect/connect-svelte/queries";
import { connectViewPath } from "@reintersect/effect/schema/permalinkUrls";
import { redirect } from "@sveltejs/kit";
import { connectViewerApiUrl } from "$lib/connectViewer/links";
import { settleViewerPage, showsViewerContent } from "$lib/connectViewer/status";
import { viewerSurface } from "$lib/connectViewer/surface";
import { backendUrlFor, publicOrigin } from "$lib/serviceOrigins";

export const config = { isr: false } satisfies Config;

const TEMPORARY_REDIRECT = 307;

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

  const loaded = queryClient.getQueryData<ViewCircle>(circle.queryKey);

  if (loaded !== undefined && viewerSurface(loaded) === "conversations") {
    redirect(TEMPORARY_REDIRECT, connectViewPath({ connectionId, key }));
  }

  const failure = await settleViewerPage({
    queryClient,
    queryKeys: [circle.queryKey, conversations.queryKey],
    endpoint,
    setHeaders,
  });

  return { apiUrl, backendUrl, connectionId, key, viewerContent: showsViewerContent(failure) };
};
