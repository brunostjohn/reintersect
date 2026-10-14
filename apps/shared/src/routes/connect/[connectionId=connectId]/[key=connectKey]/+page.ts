import type { ViewCircle } from "@reintersect/connect-svelte/types";
import type { Config } from "@sveltejs/adapter-vercel";
import type { PageLoad } from "./$types";
import {
  viewerChatQuery,
  viewerCircleQuery,
  viewerConversationsQuery,
} from "@reintersect/connect-svelte/queries";
import { Option } from "effect";
import { connectMessageParam } from "$lib/connectOg";
import { connectViewerApiUrl } from "$lib/connectViewer/links";
import { settleViewerPage, showsViewerContent } from "$lib/connectViewer/status";
import { viewerPageSurface } from "$lib/connectViewer/surface";
import { backendUrlFor, publicOrigin } from "$lib/serviceOrigins";

export const config = { isr: false } satisfies Config;

export const load: PageLoad = async ({ fetch, parent, params, url, setHeaders }) => {
  const { queryClient } = await parent();

  const { connectionId, key } = params;
  const messageId = Option.getOrNull(connectMessageParam(url.searchParams));
  const backendUrl = backendUrlFor(url);
  const apiUrl = connectViewerApiUrl({ origin: publicOrigin(url), connectionId, key });
  const endpoint = { apiUrl, fetch, connectionId, key };
  const circle = viewerCircleQuery(endpoint);
  const chat = viewerChatQuery({ ...endpoint, around: messageId, conversation: null });
  const conversations = viewerConversationsQuery({ ...endpoint, around: null });
  const prefetchChat = () => queryClient.prefetchInfiniteQuery({ ...chat, retry: false });

  await Promise.all([
    queryClient.prefetchQuery({ ...circle, retry: false }),
    messageId === null ? undefined : prefetchChat(),
  ]);

  const surface = viewerPageSurface({
    circle: queryClient.getQueryData<ViewCircle>(circle.queryKey),
    messageId,
  });

  if (surface === "conversations") {
    await queryClient.prefetchInfiniteQuery({ ...conversations, retry: false });
  } else if (messageId === null) {
    await prefetchChat();
  }

  const failure = await settleViewerPage({
    queryClient,
    queryKeys: [circle.queryKey, surface === "chat" ? chat.queryKey : conversations.queryKey],
    endpoint,
    setHeaders,
  });
  const viewerContent = showsViewerContent(failure);

  return {
    apiUrl,
    backendUrl,
    connectionId,
    key,
    messageId,
    viewerContent,
    viewerFill: viewerContent && surface === "chat",
  };
};
