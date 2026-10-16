import type { ToolSearchTarget, ToolSearchView } from "@/lib/agents/types";
import { useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { internalToolkitSlug } from "@reintersect/effect/schema/integrations";
import { queries } from "@reintersect/zero";
import { useQuery } from "@tanstack/react-query";
import { Array, Effect, Option, Predicate } from "effect";
import { eq } from "@/lib/effect/client";
import { ConnectionsRPCClient } from "@/lib/effect/rpc";
import { useMcpConnectorList } from "./useMcpConnectors";

const readConnections = Effect.fnUntraced(function* () {
  const client = yield* ConnectionsRPCClient;

  return yield* client.ListConnections();
});

export const useToolSearchConnections = ({ queries: found, targets }: ToolSearchView) => {
  const { connectors } = useMcpConnectorList(
    targets.length > 0 || Array.some(found, ({ toolkits }) => toolkits.length > 0),
  );
  const connectorOf = (toolkit: string) =>
    Option.getOrUndefined(Array.findFirst(connectors, ({ slug }) => slug === toolkit));
  const targetConnectorOf = ({ toolkit, source }: ToolSearchTarget) =>
    source === "mcp" ? connectorOf(toolkit) : undefined;
  const reachable = Array.filter(
    targets,
    (target) => target.source === "composio" || targetConnectorOf(target) !== undefined,
  );
  const catalog = Array.some(reachable, ({ source }) => source === "composio");
  const mcp = Array.some(reachable, ({ source }) => source === "mcp");
  const composio = useQuery(
    eq.queryOptions({
      queryKey: ["agentConnections", "member"],
      queryFn: readConnections,
      enabled: catalog,
    }),
  );
  const [mcpConnections, mcpDetails] = useZeroQuery(
    mcp ? queries.mcpConnections.mine({}) : undefined,
  );

  const connected = (target: ToolSearchTarget) => {
    const connector = targetConnectorOf(target);

    if (connector !== undefined)
      return Array.some(
        mcpConnections ?? [],
        ({ connectorId, refreshFailedAt }) =>
          connectorId === connector.id && Predicate.isNullable(refreshFailedAt),
      );

    return Array.some(
      composio.data ?? [],
      ({ toolkitSlug, status }) =>
        toolkitSlug === internalToolkitSlug(target.toolkit) && status === "ACTIVE",
    );
  };

  return {
    known: !(catalog && composio.isPending) && (!mcp || mcpDetails?.type === "complete"),
    connectorOf,
    targetConnectorOf,
    connected,
    targets: reachable,
  };
};

export type ToolSearchConnections = ReturnType<typeof useToolSearchConnections>;
