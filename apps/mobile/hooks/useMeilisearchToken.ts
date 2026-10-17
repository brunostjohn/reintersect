import { useQuery } from "@tanstack/react-query";
import { Effect } from "effect";
import { eq } from "@/lib/effect/client";
import { MemberRPCClient } from "@/lib/effect/rpc";
import { useMyMemberId } from "@/lib/member";

const TOKEN_STALE_MS = 15 * 60 * 1000;

const getMeilisearchToken = Effect.gen(function* () {
  const client = yield* MemberRPCClient;
  const { token } = yield* client.GetMeilisearchJWT();
  return token;
});

interface MeilisearchTokenOptions {
  readonly enabled?: boolean;
}

export const useMeilisearchToken = ({ enabled = true }: MeilisearchTokenOptions = {}) => {
  const activeMemberId = useMyMemberId();

  const tokenQuery = useQuery(
    eq.queryOptions({
      queryKey: ["meilisearchToken", activeMemberId],
      staleTime: TOKEN_STALE_MS,
      enabled,
      queryFn: () => getMeilisearchToken,
    }),
  );

  return {
    activeMemberId,
    isError: tokenQuery.isError,
    refetch: tokenQuery.refetch,
    token: tokenQuery.data,
  };
};
