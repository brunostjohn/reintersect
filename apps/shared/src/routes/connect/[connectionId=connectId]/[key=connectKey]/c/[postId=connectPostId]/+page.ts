import type { ViewConversation } from "@reintersect/connect-svelte/types";
import type { Config } from "@sveltejs/adapter-vercel";
import type { PageLoad } from "./$types";
import {
  viewerChatQuery,
  viewerCircleQuery,
  viewerConversationQuery,
  viewerRepliesQuery,
} from "@reintersect/connect-svelte/queries";
import { Option } from "effect";
import { connectReplyParam } from "$lib/connectOg";
import { connectViewerApiUrl } from "$lib/connectViewer/links";
import { settleViewerPage, showsViewerContent } from "$lib/connectViewer/status";
import { backendUrlFor, publicOrigin } from "$lib/serviceOrigins";

export const config = { isr: false } satisfies Config;

export const load: PageLoad = async ({ fetch, parent, params, url, setHeaders }) => {
  const { queryClient } = await parent();

  const { connectionId, key, postId } = params;
  const replyId = Option.getOrNull(connectReplyParam(url.searchParams));
  const backendUrl = backendUrlFor(url);
  const apiUrl = connectViewerApiUrl({ origin: publicOrigin(url), connectionId, key });
  const endpoint = { apiUrl, fetch, connectionId, key };
  const circle = viewerCircleQuery(endpoint);
  const conversation = viewerConversationQuery({ ...endpoint, postId });
  const replies = viewerRepliesQuery({ ...endpoint, postId, around: replyId });

  await Promise.all([
    queryClient.prefetchQuery({ ...circle, retry: false }),
    queryClient.prefetchQuery({ ...conversation, retry: false }),
    queryClient.prefetchInfiniteQuery({ ...replies, retry: false }),
  ]);

  if (queryClient.getQueryData<ViewConversation>(conversation.queryKey)?.fromChat === true) {
    await queryClient.prefetchInfiniteQuery({
      ...viewerChatQuery({ ...endpoint, around: null, conversation: postId }),
      retry: false,
    });
  }

  const failure = await settleViewerPage({
    queryClient,
    queryKeys: [conversation.queryKey],
    endpoint,
    setHeaders,
  });

  return {
    apiUrl,
    backendUrl,
    connectionId,
    key,
    postId,
    replyId,
    viewerContent: showsViewerContent(failure),
  };
};
