import { m } from "@reintersect/copy/messages";
import { internalToolkitSlug, isWebSearchToolkit } from "@reintersect/effect/schema/integrations";
import { useQuery } from "@tanstack/react-query";
import { Effect } from "effect";
import { eq } from "@/lib/effect/client";
import { ConnectionsRPCClient } from "@/lib/effect/rpc";

export const useToolkitName = (slug: string) => {
  const providerSlug = internalToolkitSlug(slug);
  const toolkit = useQuery(
    eq.queryOptions({
      queryKey: ["agentToolkit", providerSlug],
      enabled: providerSlug.length > 0,
      staleTime: Number.POSITIVE_INFINITY,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* ConnectionsRPCClient;
        return yield* client.GetToolkit({ slug: providerSlug });
      }),
    }),
  );
  const name = toolkit.data?.name ?? slug;

  return isWebSearchToolkit({ slug, name }) ? m.connections_web_search_name() : name;
};
