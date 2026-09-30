import type { QueryClient, QueryFunctionContext } from "@tanstack/svelte-query";
import type { ViewerSurface } from "./viewerCallWire";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "@effect/platform";
import { Duration, Effect } from "effect";
import { ViewerCallWire, viewerCallPath } from "./viewerCallWire";

export const VIEWER_CALL_TIMEOUT = Duration.seconds(5);

export interface ViewerCallQueryKeyOptions {
  readonly surface: ViewerSurface;
  readonly token: string;
}

export const viewerCallQueryKey = ({ surface, token }: ViewerCallQueryKeyOptions) =>
  ["viewer", surface, token] as const;

export interface ViewerCallQueryOptions extends ViewerCallQueryKeyOptions {
  readonly origin: string;
  readonly fetch: typeof globalThis.fetch;
}

export const viewerCallQueryOptions = ({
  origin,
  surface,
  token,
  fetch,
}: ViewerCallQueryOptions) => ({
  queryKey: viewerCallQueryKey({ surface, token }),
  queryFn: ({ signal }: QueryFunctionContext) =>
    Effect.runPromise(
      Effect.flatMap(HttpClient.HttpClient, (client) =>
        HttpClient.filterStatusOk(HttpClient.withTracerPropagation(client, false)).get(
          new URL(viewerCallPath({ surface, token }), origin),
        ),
      ).pipe(
        Effect.flatMap(HttpClientResponse.schemaBodyJson(ViewerCallWire)),
        Effect.timeout(VIEWER_CALL_TIMEOUT),
        Effect.provide(FetchHttpClient.layer),
        Effect.provideService(FetchHttpClient.Fetch, fetch),
      ),
      { signal },
    ),
  staleTime: Number.POSITIVE_INFINITY,
  retry: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
});

export interface PrefetchViewerCallOptions {
  readonly queryClient: QueryClient;
  readonly query: ReturnType<typeof viewerCallQueryOptions>;
}

export const prefetchViewerCall = ({ queryClient, query }: PrefetchViewerCallOptions) => {
  if (queryClient.defaultQueryOptions(query).enabled === false) return;

  void queryClient.prefetchQuery(query);
};
