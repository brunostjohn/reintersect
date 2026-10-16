import type { ConnectorItem } from "@/lib/agents/types";
import type { McpConnectorView } from "./types";
import { isWebSearchToolkit } from "@reintersect/effect/schema/integrations";
import { useQueries } from "@tanstack/react-query";
import { Array, Effect, Option, Order, pipe } from "effect";
import { eq } from "@/lib/effect/client";
import { ModelRPCClient } from "@/lib/effect/rpc";
import { useMcpConnectorList } from "./useMcpConnectors";

const UNSAFE_KEY_CHARACTERS = /[^a-zA-Z0-9_-]+/gu;

const SEPARATORS = /[_-]+/gu;

const BY_LONGEST_SLUG = Order.mapInput(
  Order.reverse(Order.number),
  ({ slug }: McpConnectorView) => slug.length,
);

const loadToolMeta = Effect.fnUntraced(function* (toolSlug: string) {
  const client = yield* ModelRPCClient;
  const metas = yield* client.GetToolMetas({ toolIds: [toolSlug] });

  return Option.getOrNull(Array.head(metas));
});

const toolKeyPrefixOf = (slug: string) => `mcp_${slug.replace(UNSAFE_KEY_CHARACTERS, "_")}__`;

const mcpConnectorOf = (item: ConnectorItem, connectors: readonly McpConnectorView[]) =>
  pipe(
    Array.findFirst(connectors, ({ id }) => id === item.connector?.id),
    Option.orElse(() =>
      pipe(
        Array.filter(connectors, ({ slug }) =>
          (item.toolSlug ?? "").startsWith(toolKeyPrefixOf(slug)),
        ),
        Array.sort(BY_LONGEST_SLUG),
        Array.head,
      ),
    ),
  );

const mcpProviderOf = (item: ConnectorItem, connectors: readonly McpConnectorView[]) =>
  Option.match(mcpConnectorOf(item, connectors), {
    onNone: () =>
      item.connector === undefined
        ? undefined
        : { name: item.connector.name, toolName: item.toolName, webSearch: false },
    onSome: (connector) => ({
      name: connector.name,
      toolkitSlug: connector.slug,
      toolName:
        item.toolName ??
        (item.toolSlug ?? "")
          .slice(toolKeyPrefixOf(connector.slug).length)
          .replace(SEPARATORS, " "),
      iconUrl: connector.iconUrl,
      webSearch: false,
    }),
  });

export const useConnectorProviders = (items: readonly ConnectorItem[]) => {
  const mcp = Array.some(items, ({ source }) => source === "mcp");
  const { connectors } = useMcpConnectorList(mcp);
  const slugs = Array.dedupe(
    Array.filterMap(items, ({ source, toolSlug }) =>
      source === "composio" ? Option.fromNullable(toolSlug) : Option.none(),
    ),
  );
  const metas = useQueries({
    queries: Array.map(slugs, (toolSlug) =>
      eq.queryOptions({
        queryKey: ["composio", "tool", toolSlug],
        queryFn: () => loadToolMeta(toolSlug),
        staleTime: Number.POSITIVE_INFINITY,
        retry: false,
      }),
    ),
  });

  return (item: ConnectorItem) => {
    if (item.source === "mcp") return mcpProviderOf(item, connectors);

    const meta = metas[slugs.indexOf(item.toolSlug ?? "")]?.data ?? undefined;
    const toolkitSlug = item.toolkit ?? meta?.toolkitSlug;
    const webSearch =
      toolkitSlug !== undefined &&
      isWebSearchToolkit({ slug: toolkitSlug, name: meta?.name ?? "" });

    if (meta === undefined) return webSearch ? { name: "", toolkitSlug, webSearch } : undefined;

    return { name: meta.name, toolkitSlug, toolName: meta.toolName, webSearch };
  };
};
