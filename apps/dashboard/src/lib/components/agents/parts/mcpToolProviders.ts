import type { IntegrationInstalledConnector } from "$lib/components/editor/adapters/types";
import type { ToolProvider } from "./multiExecuteActivity";
import { Array, Option, Order, pipe } from "effect";
import { toolDisplayName } from "$lib/components/agents/integrations/integrationToolParts";

const UNSAFE_KEY_CHARACTERS = /[^a-zA-Z0-9_-]+/gu;

const BY_LONGEST_SLUG = Order.mapInput(
  Order.reverse(Order.number),
  ({ slug }: IntegrationInstalledConnector) => slug.length,
);

const toolKeyPrefixOf = (connectorSlug: string) =>
  `mcp_${connectorSlug.replace(UNSAFE_KEY_CHARACTERS, "_")}__`;

export const mcpToolProviderOf = (
  toolSlug: string,
  connectors: ReadonlyArray<IntegrationInstalledConnector>,
) =>
  pipe(
    Array.filter(connectors, ({ slug }) => toolSlug.startsWith(toolKeyPrefixOf(slug))),
    Array.sort(BY_LONGEST_SLUG),
    Array.head,
    Option.map(
      (connector): ToolProvider => ({
        toolkitSlug: connector.slug,
        name: connector.name,
        toolName: toolDisplayName(toolSlug.slice(toolKeyPrefixOf(connector.slug).length)),
        connector: {
          connectorId: connector.connectorId,
          appId: connector.app?.appId ?? null,
          iconAssetId: connector.app?.iconAssetId ?? null,
        },
      }),
    ),
    Option.getOrUndefined,
  );
