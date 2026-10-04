import type { Config } from "@sveltejs/adapter-vercel";
import type { PageLoad } from "./$types";
import { viewerCallRecapQuery } from "@reintersect/connect-svelte/queries";
import { settledViewerFailure, viewerPageHeaders } from "$lib/connectViewer/status";
import { backendUrlFor } from "$lib/serviceOrigins";

export const config = { isr: false } satisfies Config;

export const load: PageLoad = async ({ data, fetch, parent, params, url, setHeaders }) => {
  const { queryClient } = await parent();

  const { connectionId, key, postId, callId } = params;
  const backendUrl = backendUrlFor(url);
  const recap = viewerCallRecapQuery({ backendUrl, fetch, connectionId, key, postId, callId });

  await queryClient.prefetchQuery({ ...recap, retry: false });

  setHeaders(viewerPageHeaders(settledViewerFailure({ queryClient, queryKeys: [recap.queryKey] })));

  return { ...data, backendUrl, connectionId, key, postId, callId };
};
