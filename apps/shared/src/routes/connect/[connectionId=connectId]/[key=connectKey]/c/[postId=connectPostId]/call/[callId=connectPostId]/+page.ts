import type { Config } from "@sveltejs/adapter-vercel";
import type { PageLoad } from "./$types";
import { viewerCallRecapQuery } from "@reintersect/connect-svelte/queries";
import { connectViewerApiUrl } from "$lib/connectViewer/links";
import { settleViewerPage } from "$lib/connectViewer/status";
import { publicOrigin } from "$lib/serviceOrigins";

export const config = { isr: false } satisfies Config;

export const load: PageLoad = async ({ data, fetch, parent, params, url, setHeaders }) => {
  const { queryClient } = await parent();

  const { connectionId, key, postId, callId } = params;
  const apiUrl = connectViewerApiUrl({ origin: publicOrigin(url), connectionId, key });
  const endpoint = { apiUrl, fetch, connectionId, key };
  const recap = viewerCallRecapQuery({ ...endpoint, postId, callId });

  await queryClient.prefetchQuery({ ...recap, retry: false });

  await settleViewerPage({ queryClient, queryKeys: [recap.queryKey], endpoint, setHeaders });

  return { ...data, apiUrl, connectionId, key, postId, callId };
};
