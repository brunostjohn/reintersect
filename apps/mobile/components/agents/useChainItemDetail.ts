import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useQuery as useRemoteQuery } from "@tanstack/react-query";
import { Effect } from "effect";
import { hasStoredOutput, withOutput } from "@/lib/agents/storedOutput";
import { APIClient } from "@/lib/effect/api";
import { eq } from "@/lib/effect/client";

const DETAIL_TTL = "5m";

interface ChainItemDetailOptions {
  readonly conversationId: string;
  readonly itemId: string;
}

export const loadStoredOutput = ({ conversationId, itemId }: ChainItemDetailOptions) =>
  Effect.flatMap(APIClient, (client) =>
    client.Chat.chatItemOutput({ path: { id: conversationId, itemId } }),
  ).pipe(
    Effect.map(({ output }) => output),
    Effect.withSpan("agents.itemOutput.load", {
      attributes: { "gen_ai.conversation.id": conversationId, "transcript.item_id": itemId },
    }),
  );

export const useChainItemDetail = (options: ChainItemDetailOptions) => {
  const { conversationId, itemId } = options;
  const [detail, result] = useQuery(queries.ai.chainItemDetail({ conversationId, itemId }), {
    ttl: DETAIL_TTL,
  });
  const queried: unknown = detail?.part;
  const stored = queried !== undefined && hasStoredOutput(queried);
  const full = useRemoteQuery(
    eq.queryOptions({
      queryKey: ["agents", "itemOutput", conversationId, itemId],
      queryFn: () => loadStoredOutput(options),
      enabled: stored,
      staleTime: Number.POSITIVE_INFINITY,
      retry: false,
    }),
  );
  const restored = stored && full.data !== undefined ? withOutput(queried, full.data) : undefined;
  const part = stored ? restored : queried;

  return {
    part,
    missing: part === undefined && !stored && result.type === "complete",
    summary: stored && restored === undefined ? queried : undefined,
    restored: restored !== undefined,
    failed: full.isError || result.type === "error",
    retry: () => void full.refetch(),
  };
};
