import { Effect } from "effect";
import { AgentsRPCClient, eq } from "$lib/effect";

export const RECENT_ACTIVITY_STALE_TIME_MS = 60_000;
export const CODING_REPOSITORIES_STALE_TIME_MS = 10 * 60_000;

export const recentActivityQueryKey = (memberId: string) => ["agents", "recent-activity", memberId];

export const recentActivityQueryOptions = (memberId: string) =>
  eq.queryOptions({
    queryKey: recentActivityQueryKey(memberId),
    staleTime: RECENT_ACTIVITY_STALE_TIME_MS,
    queryFn: Effect.fnUntraced(function* () {
      const client = yield* AgentsRPCClient;

      return yield* client.ListRecentActivity();
    }),
  });

export const codingRepositoriesQueryKey = (orgId: string) => [
  "agents",
  "coding-repositories",
  orgId,
];

export const codingRepositoriesQueryOptions = (orgId: string) =>
  eq.queryOptions({
    queryKey: codingRepositoriesQueryKey(orgId),
    staleTime: CODING_REPOSITORIES_STALE_TIME_MS,
    queryFn: Effect.fnUntraced(function* () {
      const client = yield* AgentsRPCClient;

      return yield* client.ListCodingRepositories();
    }),
  });
