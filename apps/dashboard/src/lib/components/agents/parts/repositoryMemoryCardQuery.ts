import { Effect } from "effect";
import { AgentsRPCClient, eq } from "$lib/effect";

const REPOSITORY_MEMORY_CARD_STALE_TIME_MS = 5 * 60_000;

type AgentsClient = Effect.Effect.Success<typeof AgentsRPCClient>;

export type RepositoryMemoryCard = Effect.Effect.Success<
  ReturnType<AgentsClient["RepositoryMemoryCard"]>
>;

interface RepositoryMemoryCardQueryOptions {
  orgId: string;
  repositoryId: string;
}

export const repositoryMemoryCardQueryOptions = ({
  orgId,
  repositoryId,
}: RepositoryMemoryCardQueryOptions) =>
  eq.queryOptions({
    queryKey: ["agents", "repository-memory-card", orgId, repositoryId],
    staleTime: REPOSITORY_MEMORY_CARD_STALE_TIME_MS,
    queryFn: Effect.fnUntraced(function* () {
      const client = yield* AgentsRPCClient;

      return yield* client.RepositoryMemoryCard({ repositoryId });
    }),
  });
