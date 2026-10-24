<script module lang="ts">
  import type { Connection } from "@reintersect/backend/schema";
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import { AgentConnections } from "$lib/components/ui/settings/parts/agents";
  import {
    STORY_CONNECTION,
    STORY_CONNECTION_EXPIRED,
    STORY_CONNECTOR_APP,
    STORY_CONNECTOR_NEW,
    STORY_CONNECTOR_OFF,
  } from "$lib/components/ui/settings/parts/organisation/integrations/integrationStoryFixtures";
  import ConnectionsListPlayground from "./ConnectionsListPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Agent connectors",
    parameters: { layout: "fullscreen" },
  });

  type PlaygroundProps = Omit<ComponentProps<typeof ConnectionsListPlayground>, "children">;

  const appConnection = (overrides: Partial<Connection>): Connection => ({
    id: "acc_slack",
    toolkitSlug: "slack",
    toolkitName: "Slack",
    status: "ACTIVE",
    statusReason: null,
    isDisabled: false,
    createdAt: "2026-08-12T09:00:00.000Z",
    ...overrides,
  });

  const APP_CONNECTIONS = [
    appConnection({}),
    appConnection({
      id: "acc_gmail",
      toolkitSlug: "gmail",
      toolkitName: "Gmail",
      createdAt: "2026-09-02T09:00:00.000Z",
    }),
  ];

  const HUBBLE_CONNECTOR = {
    ...STORY_CONNECTOR_APP,
    app: { ...STORY_CONNECTOR_APP.app, iconAssetId: "https://picsum.photos/seed/hubble-app/128" },
  };

  const HUBBLE = {
    ...STORY_CONNECTION,
    id: "connection-hubble",
    connectorId: HUBBLE_CONNECTOR.id,
    connector: HUBBLE_CONNECTOR,
    createdAt: Date.UTC(2026, 9, 5, 10, 0, 0),
  };

  const SENTRY = {
    ...STORY_CONNECTION,
    id: "connection-sentry",
    connectorId: STORY_CONNECTOR_NEW.id,
    connector: STORY_CONNECTOR_NEW,
    createdAt: Date.UTC(2026, 8, 20, 15, 0, 0),
  };

  const NOTION_OFF = {
    ...STORY_CONNECTION_EXPIRED,
    id: "connection-notion",
    connectorId: STORY_CONNECTOR_OFF.id,
    connector: STORY_CONNECTOR_OFF,
    createdAt: Date.UTC(2026, 7, 28, 11, 0, 0),
  };

  const MCP_CONNECTIONS = [HUBBLE, STORY_CONNECTION_EXPIRED, SENTRY, NOTION_OFF];

  const openDisconnect = async (canvasElement: HTMLElement) => {
    const page = within(canvasElement.ownerDocument.body);

    await userEvent.click(await page.findByRole("button", { name: "Actions for Linear" }));
    await userEvent.click(await page.findByRole("menuitem", { name: "Disconnect" }));
  };
</script>

{#snippet connectors(props: PlaygroundProps)}
  <ConnectionsListPlayground {...props}>
    <AgentConnections />
  </ConnectionsListPlayground>
{/snippet}

<Story name="Loading">
  {@render connectors({ composio: "loading", mcpConnections: "loading" })}
</Story>

<Story name="Error"> {@render connectors({ composio: "error", mcpConnections: "error" })} </Story>

<Story name="Empty"> {@render connectors({ composio: [], mcpConnections: [] })} </Story>

<Story name="No MCP connections">
  {@render connectors({ composio: APP_CONNECTIONS, mcpConnections: [] })}
</Story>

<Story name="With MCP connections">
  {@render connectors({
    composio: APP_CONNECTIONS,
    mcpConnections: MCP_CONNECTIONS,
    mcpConnectors: [HUBBLE_CONNECTOR],
  })}
</Story>

<Story name="Only MCP connections">
  {@render connectors({
    composio: [],
    mcpConnections: MCP_CONNECTIONS,
    mcpConnectors: [HUBBLE_CONNECTOR],
  })}
</Story>

<Story name="MCP connections while apps load">
  {@render connectors({
    composio: "loading",
    mcpConnections: MCP_CONNECTIONS,
    mcpConnectors: [HUBBLE_CONNECTOR],
  })}
</Story>

<Story name="Reading on its own">
  {@render connectors({
    composio: APP_CONNECTIONS,
    mcpConnections: MCP_CONNECTIONS,
    mcpConnectors: [HUBBLE_CONNECTOR],
    proactiveReads: [
      { source: "composio", key: "gmail", enabled: true },
      { source: "mcp", key: HUBBLE_CONNECTOR.id, enabled: true },
    ],
  })}
</Story>

<Story name="Reading on its own while loading">
  {@render connectors({
    composio: APP_CONNECTIONS,
    mcpConnections: MCP_CONNECTIONS,
    mcpConnectors: [HUBBLE_CONNECTOR],
    proactiveReads: "loading",
  })}
</Story>

<Story name="Reading on its own failed to load">
  {@render connectors({
    composio: APP_CONNECTIONS,
    mcpConnections: MCP_CONNECTIONS,
    mcpConnectors: [HUBBLE_CONNECTOR],
    proactiveReads: "error",
  })}
</Story>

<Story name="Disconnect confirmation" play={({ canvasElement }) => openDisconnect(canvasElement)}>
  {@render connectors({
    composio: APP_CONNECTIONS,
    mcpConnections: MCP_CONNECTIONS,
    mcpConnectors: [HUBBLE_CONNECTOR],
  })}
</Story>

<Story name="With MCP connections, narrow">
  <div class="max-w-[390px]">
    {@render connectors({
      composio: APP_CONNECTIONS,
      mcpConnections: MCP_CONNECTIONS,
      mcpConnectors: [HUBBLE_CONNECTOR],
    })}
  </div>
</Story>
