import type { CreateQueryOptions } from "@tanstack/svelte-query";
import type {
  ViewCallRecap,
  ViewChatPage,
  ViewCircle,
  ViewConversation,
  ViewConversationPage,
  ViewerChatPageParam,
  ViewerEndpoint,
  ViewerIndexPageParam,
  ViewerLink,
  ViewerReplyPageParam,
  ViewGate,
  ViewReplyPage,
  ViewResources,
} from "./types";
import type { ViewerRequestError } from "./viewerFailure";
import {
  ConnectViewCallRecapSchema,
  ConnectViewChatPageSchema,
  ConnectViewCircleSchema,
  ConnectViewConversationPageSchema,
  ConnectViewConversationSchema,
  ConnectViewGateSchema,
  ConnectViewReplyPageSchema,
} from "@reintersect/effect/schema/connectView";
import { infiniteQueryOptions } from "@tanstack/svelte-query";
import { Array, Duration, Effect } from "effect";
import { ViewerTimeoutError, viewerQueryFailure } from "./viewerFailure";
import { hasVideoTokens } from "./viewerPages";
import { runViewerRequest, viewerGet, viewerUrl } from "./viewerRequest";

const VIEWER_INDEX_PAGE_SIZE = 25;

const VIEWER_REPLY_PAGE_SIZE = 50;

const VIEWER_CHAT_PAGE_SIZE = 50;

const VIEWER_STALE = Duration.minutes(1);

const VIDEO_TOKEN_REFRESH = Duration.hours(11);

const retryTransient = (failureCount: number, error: unknown) =>
  failureCount < 2 &&
  viewerQueryFailure(error) === "failed" &&
  !(error instanceof ViewerTimeoutError);

const videoTokenRefresh = (resources: ReadonlyArray<ViewResources>) =>
  hasVideoTokens(resources) && Duration.toMillis(VIDEO_TOKEN_REFRESH);

const indexEntry = (around: string | null): ViewerIndexPageParam =>
  around === null ? {} : { around };

const replyEntry = (around: string | null): ViewerReplyPageParam =>
  around === null ? {} : { around };

const chatEntry = (around: string | null): ViewerChatPageParam =>
  around === null ? {} : { around };

const isMissingAnchor = ({ reason }: ViewerRequestError) =>
  reason === "ConnectViewItemNotFoundError";

export interface ViewerCircleQueryOptions extends ViewerEndpoint, ViewerLink {}

export interface ViewerConversationsQueryOptions extends ViewerCircleQueryOptions {
  readonly around: string | null;
}

export interface ViewerConversationQueryOptions extends ViewerCircleQueryOptions {
  readonly postId: string;
}

export interface ViewerRepliesQueryOptions extends ViewerConversationQueryOptions {
  readonly around: string | null;
}

export interface ViewerCallRecapQueryOptions extends ViewerConversationQueryOptions {
  readonly callId: string;
}

export interface ViewerChatQueryOptions extends ViewerCircleQueryOptions {
  readonly around: string | null;
  readonly conversation: string | null;
}

export const viewerIndexPaging = (around: string | null) => ({
  initialPageParam: indexEntry(around),
  getNextPageParam: ({ olderCursor }: ViewConversationPage): ViewerIndexPageParam | undefined =>
    olderCursor === null ? undefined : { cursor: olderCursor, direction: "older" },
  getPreviousPageParam: ({
    newerCursor,
  }: ViewConversationPage): ViewerIndexPageParam | undefined =>
    newerCursor === null ? undefined : { cursor: newerCursor, direction: "newer" },
});

export const viewerReplyPaging = (around: string | null) => ({
  initialPageParam: replyEntry(around),
  getNextPageParam: ({ nextCursor }: ViewReplyPage): ViewerReplyPageParam | undefined =>
    nextCursor === null ? undefined : { cursor: nextCursor, direction: "forward" },
  getPreviousPageParam: ({ previousCursor }: ViewReplyPage): ViewerReplyPageParam | undefined =>
    previousCursor === null ? undefined : { cursor: previousCursor, direction: "backward" },
});

export const viewerChatPaging = (around: string | null) => ({
  initialPageParam: chatEntry(around),
  getNextPageParam: ({ nextCursor }: ViewChatPage): ViewerChatPageParam | undefined =>
    nextCursor === null ? undefined : { cursor: nextCursor, direction: "forward" },
  getPreviousPageParam: ({ previousCursor }: ViewChatPage): ViewerChatPageParam | undefined =>
    previousCursor === null ? undefined : { cursor: previousCursor, direction: "backward" },
});

export const viewerCircleQuery = ({ apiUrl, fetch, ...link }: ViewerCircleQueryOptions) =>
  ({
    queryKey: ["connect-view", link.connectionId, link.key, "circle"],
    staleTime: Duration.toMillis(VIEWER_STALE),
    refetchOnWindowFocus: false,
    retry: retryTransient,
    queryFn: ({ signal }) =>
      runViewerRequest(
        viewerGet({
          url: viewerUrl({ apiUrl, path: ["circle"] }),
          schema: ConnectViewCircleSchema,
        }),
        { fetch, signal },
      ),
  }) satisfies CreateQueryOptions<ViewCircle>;

export const viewerConversationsQuery = ({
  around,
  apiUrl,
  fetch,
  ...link
}: ViewerConversationsQueryOptions) => {
  const url = viewerUrl({ apiUrl, path: ["conversations"] });
  const request = (urlParams: ViewerIndexPageParam) =>
    viewerGet({
      url,
      urlParams: { ...urlParams, limit: VIEWER_INDEX_PAGE_SIZE },
      schema: ConnectViewConversationPageSchema,
    });

  return infiniteQueryOptions({
    queryKey: ["connect-view", link.connectionId, link.key, "conversations"],
    staleTime: Duration.toMillis(VIEWER_STALE),
    refetchOnWindowFocus: false,
    refetchOnMount: true,
    refetchInterval: (query) =>
      videoTokenRefresh(Array.map(query.state.data?.pages ?? [], ({ resources }) => resources)),
    retry: retryTransient,
    ...viewerIndexPaging(around),
    queryFn: ({ pageParam, signal }) =>
      runViewerRequest(
        request(pageParam).pipe(
          Effect.catchTag("ViewerRequestError", (error) =>
            isMissingAnchor(error) && pageParam.around !== undefined
              ? request({})
              : Effect.fail(error),
          ),
        ),
        { fetch, signal },
      ),
  });
};

export const viewerConversationQuery = ({
  apiUrl,
  fetch,
  postId,
  ...link
}: ViewerConversationQueryOptions) =>
  ({
    queryKey: ["connect-view", link.connectionId, link.key, "conversation", postId],
    staleTime: Duration.toMillis(VIEWER_STALE),
    refetchOnWindowFocus: false,
    retry: retryTransient,
    queryFn: ({ signal }) =>
      runViewerRequest(
        viewerGet({
          url: viewerUrl({ apiUrl, path: ["conversations", postId] }),
          schema: ConnectViewConversationSchema,
        }),
        { fetch, signal },
      ),
    refetchInterval: (query) => videoTokenRefresh(Array.fromNullable(query.state.data?.resources)),
  }) satisfies CreateQueryOptions<ViewConversation>;

export const viewerRepliesQuery = ({
  around,
  apiUrl,
  fetch,
  postId,
  ...link
}: ViewerRepliesQueryOptions) => {
  const url = viewerUrl({ apiUrl, path: ["conversations", postId, "replies"] });
  const request = (urlParams: ViewerReplyPageParam) =>
    viewerGet({
      url,
      urlParams: { ...urlParams, limit: VIEWER_REPLY_PAGE_SIZE },
      schema: ConnectViewReplyPageSchema,
    });

  return infiniteQueryOptions({
    queryKey: [
      "connect-view",
      link.connectionId,
      link.key,
      "conversation",
      postId,
      "replies",
      around,
    ],
    staleTime: Duration.toMillis(VIEWER_STALE),
    refetchOnWindowFocus: false,
    refetchOnMount: true,
    refetchInterval: (query) =>
      videoTokenRefresh(Array.map(query.state.data?.pages ?? [], ({ resources }) => resources)),
    retry: retryTransient,
    ...viewerReplyPaging(around),
    queryFn: ({ pageParam, signal }) =>
      runViewerRequest(
        request(pageParam).pipe(
          Effect.catchTag("ViewerRequestError", (error) =>
            isMissingAnchor(error) && pageParam.around !== undefined
              ? request({})
              : Effect.fail(error),
          ),
        ),
        { fetch, signal },
      ),
  });
};

export const viewerChatQuery = ({
  around,
  conversation,
  apiUrl,
  fetch,
  ...link
}: ViewerChatQueryOptions) => {
  const url = viewerUrl({ apiUrl, path: ["chat"] });
  const scope = conversation === null ? {} : { conversation };
  const request = (urlParams: ViewerChatPageParam) =>
    viewerGet({
      url,
      urlParams: { ...urlParams, ...scope, limit: VIEWER_CHAT_PAGE_SIZE },
      schema: ConnectViewChatPageSchema,
    });

  return infiniteQueryOptions({
    queryKey: ["connect-view", link.connectionId, link.key, "chat", conversation, around],
    staleTime: Duration.toMillis(VIEWER_STALE),
    refetchOnWindowFocus: false,
    refetchOnMount: true,
    refetchInterval: (query) =>
      videoTokenRefresh(Array.map(query.state.data?.pages ?? [], ({ resources }) => resources)),
    retry: retryTransient,
    ...viewerChatPaging(around),
    queryFn: ({ pageParam, signal }) =>
      runViewerRequest(
        request(pageParam).pipe(
          Effect.catchTag("ViewerRequestError", (error) =>
            isMissingAnchor(error) && pageParam.around !== undefined
              ? request({})
              : Effect.fail(error),
          ),
        ),
        { fetch, signal },
      ),
  });
};

export const viewerCallRecapQuery = ({
  apiUrl,
  callId,
  fetch,
  postId,
  ...link
}: ViewerCallRecapQueryOptions) =>
  ({
    queryKey: ["connect-view", link.connectionId, link.key, "conversation", postId, "call", callId],
    staleTime: Duration.toMillis(VIEWER_STALE),
    refetchOnWindowFocus: false,
    retry: retryTransient,
    queryFn: ({ signal }) =>
      runViewerRequest(
        viewerGet({
          url: viewerUrl({ apiUrl, path: ["conversations", postId, "calls", callId] }),
          schema: ConnectViewCallRecapSchema,
        }),
        { fetch, signal },
      ),
  }) satisfies CreateQueryOptions<ViewCallRecap>;

export const viewerGateQuery = ({ apiUrl, fetch, ...link }: ViewerCircleQueryOptions) =>
  ({
    queryKey: ["connect-view", link.connectionId, link.key, "gate"],
    staleTime: Duration.toMillis(VIEWER_STALE),
    refetchOnWindowFocus: false,
    retry: retryTransient,
    queryFn: ({ signal }) =>
      runViewerRequest(
        viewerGet({
          url: viewerUrl({ apiUrl, path: ["gate"] }),
          urlParams: { purpose: "page" },
          schema: ConnectViewGateSchema,
        }),
        { fetch, signal },
      ),
  }) satisfies CreateQueryOptions<ViewGate>;
