import type { Config } from "@sveltejs/adapter-vercel";
import type { PageLoad } from "./$types";
import {
  viewerCircleQuery,
  viewerConversationQuery,
  viewerRepliesQuery,
} from "@reintersect/connect-svelte/queries";
import { Option } from "effect";
import { connectReplyParam } from "$lib/connectOg";
import { settledViewerFailure, viewerPageHeaders } from "$lib/connectViewer/status";
import { backendUrlFor } from "$lib/serviceOrigins";

export const config = { isr: false } satisfies Config;

export const load: PageLoad = async ({ fetch, parent, params, url, setHeaders }) => {
  const { queryClient } = await parent();

  const { connectionId, key, postId } = params;
  const replyId = Option.getOrNull(connectReplyParam(url.searchParams));
  const backendUrl = backendUrlFor(url);
  const endpoint = { backendUrl, fetch, connectionId, key };
  const circle = viewerCircleQuery(endpoint);
  const conversation = viewerConversationQuery({ ...endpoint, postId });
  const replies = viewerRepliesQuery({ ...endpoint, postId, around: replyId });

  await Promise.all([
    queryClient.prefetchQuery({ ...circle, retry: false }),
    queryClient.prefetchQuery({ ...conversation, retry: false }),
    queryClient.prefetchInfiniteQuery({ ...replies, retry: false }),
  ]);

  setHeaders(
    viewerPageHeaders(settledViewerFailure({ queryClient, queryKeys: [conversation.queryKey] })),
  );

  return { backendUrl, connectionId, key, postId, replyId };
};
