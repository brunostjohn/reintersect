import { Duration, Effect, Option } from "effect";
import { AppsRPCClient, eq } from "$lib/effect";
import { appsFailureTag } from "./appFailures";

const GITHUB_LISTING_STALE_TIME = Duration.toMillis(Duration.minutes(1));

const GITHUB_LISTING_RETRIES = 2;

const retryUnavailable = (failureCount: number, error: unknown) =>
  failureCount < GITHUB_LISTING_RETRIES &&
  Option.contains(appsFailureTag(error), "AppGithubUnavailableError");

export const appGithubRepositoriesQueryKey = (appId: string) => [
  "apps",
  "github-repositories",
  appId,
];

export const appGithubRepositoriesQueryOptions = (appId: string) =>
  eq.queryOptions({
    queryKey: appGithubRepositoriesQueryKey(appId),
    staleTime: GITHUB_LISTING_STALE_TIME,
    refetchOnMount: true,
    retry: retryUnavailable,
    queryFn: Effect.fnUntraced(function* () {
      const client = yield* AppsRPCClient;

      return yield* client.ListAppGithubRepositories({ appId });
    }),
  });

export const appGithubTrustScopesQueryKey = (appId: string, repository: string) => [
  "apps",
  "github-trust-scopes",
  appId,
  repository.toLowerCase(),
];

export const appGithubTrustScopesQueryOptions = (appId: string, repository: string | null) =>
  eq.queryOptions({
    queryKey: appGithubTrustScopesQueryKey(appId, repository ?? ""),
    enabled: repository !== null,
    staleTime: GITHUB_LISTING_STALE_TIME,
    refetchOnMount: true,
    retry: retryUnavailable,
    queryFn: Effect.fnUntraced(function* () {
      const client = yield* AppsRPCClient;

      return yield* client.ListAppGithubTrustScopes({ appId, repository: repository ?? "" });
    }),
  });
