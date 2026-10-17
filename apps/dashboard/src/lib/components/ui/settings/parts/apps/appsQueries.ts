import type { AppDeliveriesPage, AppDeliveryFilter } from "./types";
import { Duration, Effect } from "effect";
import { AppsRPCClient, eq } from "$lib/effect";

const RUNTIME_LOGS_LIMIT = 100;

const SOURCE_GITHUB_TARGET_STALE_TIME = Duration.toMillis(Duration.minutes(1));

const DELIVERY_STATUS_FILTER = {
  all: undefined,
  failed: "failed",
  dead: "dead",
} as const satisfies Record<AppDeliveryFilter, "failed" | "dead" | undefined>;

export const appEnvVarsQueryKey = (appId: string) => ["apps", "env-vars", appId];

export const appDeliveriesQueryPrefix = (appId: string) => ["apps", "deliveries", appId];

const appDeliveriesQueryKey = (appId: string, filter: AppDeliveryFilter) => [
  ...appDeliveriesQueryPrefix(appId),
  filter,
];

const appRuntimeLogsQueryKey = (appId: string) => ["apps", "runtime-logs", appId];

export const appSourceGithubTargetQueryKey = (appId: string) => [
  "apps",
  "source-github-target",
  appId,
];

export const appEnvVarsQueryOptions = (appId: string) =>
  eq.queryOptions({
    queryKey: appEnvVarsQueryKey(appId),
    queryFn: Effect.fnUntraced(function* () {
      const client = yield* AppsRPCClient;

      return yield* client.ListAppEnvVars({ appId });
    }),
  });

export const appDeliveriesQueryOptions = (appId: string, filter: AppDeliveryFilter) =>
  eq.infiniteQueryOptions({
    queryKey: appDeliveriesQueryKey(appId, filter),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage: AppDeliveriesPage) => lastPage.nextCursor ?? undefined,
    queryFn: Effect.fnUntraced(function* ({ pageParam }) {
      const client = yield* AppsRPCClient;

      return yield* client.ListAppDeliveries({
        appId,
        status: DELIVERY_STATUS_FILTER[filter],
        cursor: pageParam,
      });
    }),
  });

export const appRuntimeLogsQueryOptions = (appId: string) =>
  eq.queryOptions({
    queryKey: appRuntimeLogsQueryKey(appId),
    queryFn: Effect.fnUntraced(function* () {
      const client = yield* AppsRPCClient;

      return yield* client.ReadAppRuntimeLogs({ appId, limit: RUNTIME_LOGS_LIMIT });
    }),
  });

export const appSourceGithubTargetQueryOptions = (appId: string) =>
  eq.queryOptions({
    queryKey: appSourceGithubTargetQueryKey(appId),
    staleTime: SOURCE_GITHUB_TARGET_STALE_TIME,
    queryFn: Effect.fnUntraced(function* () {
      const client = yield* AppsRPCClient;

      return yield* client.GetAppSourceGithubTarget({ appId });
    }),
  });
