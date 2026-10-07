import type { ViewerCircleQueryOptions } from "@reintersect/connect-svelte/queries";
import type { ViewerQueryFailure } from "@reintersect/connect-svelte/types";
import type { QueryClient, QueryKey } from "@tanstack/svelte-query";
import { viewerQueryFailure } from "@reintersect/connect-svelte/failure";
import { viewerGateQuery } from "@reintersect/connect-svelte/queries";
import { Array, Match, Option, pipe } from "effect";
import { SHARED_STATUS_HEADER } from "$lib/constants";

const HTTP_OK = 200;

const HTTP_NOT_FOUND = 404;

const HTTP_SERVICE_UNAVAILABLE = 503;

const VIEWER_CACHE_CONTROL = "private, no-store";

const FAILURE_PRIORITY: ReadonlyArray<ViewerQueryFailure> = [
  "invalid",
  "notMember",
  "signIn",
  "missing",
  "failed",
];

export interface ViewerQueryOutcome {
  readonly data: unknown;
  readonly error: unknown;
}

const outcomeFailure = ({ data, error }: ViewerQueryOutcome) =>
  pipe(
    Option.fromNullable(error),
    Option.map(viewerQueryFailure),
    Option.filter((failure) => failure !== "failed" || data === undefined),
  );

export const viewerPageFailure = (outcomes: ReadonlyArray<ViewerQueryOutcome>) => {
  const failures = Array.filterMap(outcomes, outcomeFailure);

  return Option.getOrNull(
    Array.findFirst(FAILURE_PRIORITY, (failure) => Array.contains(failures, failure)),
  );
};

export interface SettledViewerFailureOptions {
  readonly queryClient: QueryClient;
  readonly queryKeys: ReadonlyArray<QueryKey>;
}

export const settledViewerFailure = ({ queryClient, queryKeys }: SettledViewerFailureOptions) =>
  viewerPageFailure(
    Array.filterMap(queryKeys, (queryKey) =>
      Option.fromNullable(queryClient.getQueryState(queryKey)),
    ),
  );

export const isViewerGated = (failure: ViewerQueryFailure | null) =>
  failure === "signIn" || failure === "notMember";

export const showsViewerContent = (failure: ViewerQueryFailure | null) =>
  failure !== "invalid" && !isViewerGated(failure);

export const viewerPageStatus = (failure: ViewerQueryFailure | null) =>
  Match.value(failure).pipe(
    Match.when("invalid", () => HTTP_NOT_FOUND),
    Match.when("missing", () => HTTP_NOT_FOUND),
    Match.when("failed", () => HTTP_SERVICE_UNAVAILABLE),
    Match.orElse(() => HTTP_OK),
  );

export const viewerPageHeaders = (failure: ViewerQueryFailure | null) => {
  const status = viewerPageStatus(failure);
  const cacheControl = { "cache-control": VIEWER_CACHE_CONTROL };

  return status === HTTP_OK
    ? cacheControl
    : { ...cacheControl, [SHARED_STATUS_HEADER]: String(status) };
};

export interface SettleViewerPageOptions extends SettledViewerFailureOptions {
  readonly endpoint: ViewerCircleQueryOptions;
  readonly setHeaders: (headers: Record<string, string>) => void;
}

export const settleViewerPage = async ({
  queryClient,
  queryKeys,
  endpoint,
  setHeaders,
}: SettleViewerPageOptions) => {
  const failure = settledViewerFailure({ queryClient, queryKeys });

  if (isViewerGated(failure)) {
    await queryClient.prefetchQuery({ ...viewerGateQuery(endpoint), retry: false });
  }

  setHeaders(viewerPageHeaders(failure));

  return failure;
};
