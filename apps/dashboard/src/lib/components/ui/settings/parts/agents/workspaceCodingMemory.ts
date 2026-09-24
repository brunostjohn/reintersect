import { Effect } from "effect";
import { AgentsRPCClient, eq } from "$lib/effect";

const WORKSPACE_CODING_MEMORY_STALE_TIME_MS = 5 * 60_000;

type AgentsClient = Effect.Effect.Success<typeof AgentsRPCClient>;

export type WorkspaceCodingMemory = Effect.Effect.Success<
  ReturnType<AgentsClient["WorkspaceCodingMemory"]>
>;

export type WorkspaceCodingRepository = WorkspaceCodingMemory["repositories"][number];

export type WorkspaceCodingTotals = WorkspaceCodingMemory["totals"];

export const workspaceCodingMemoryQueryKey = (orgId: string) => [
  "agents",
  "workspace-coding-memory",
  orgId,
];

export const workspaceCodingMemoryQueryOptions = (orgId: string) =>
  eq.queryOptions({
    queryKey: workspaceCodingMemoryQueryKey(orgId),
    staleTime: WORKSPACE_CODING_MEMORY_STALE_TIME_MS,
    queryFn: Effect.fnUntraced(function* () {
      const client = yield* AgentsRPCClient;

      return yield* client.WorkspaceCodingMemory();
    }),
  });
