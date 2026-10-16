<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    STORY_CONNECTION,
    STORY_CONNECTION_EXPIRED,
    STORY_CONNECTOR,
    STORY_CONNECTOR_APP,
    STORY_CONNECTOR_NEW,
    STORY_CONNECTOR_OFF,
    STORY_CONNECTOR_REVIEW,
  } from "$lib/components/ui/settings/parts/organisation/integrations/integrationStoryFixtures";
  import WorkspaceIntegrationsPlayground from "$lib/components/ui/settings/parts/organisation/integrations/WorkspaceIntegrationsPlayground.svelte";
  import McpServerPage from "./McpServerPage.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integrations/MCP server page",
    parameters: { layout: "fullscreen" },
  });

  type World = Omit<ComponentProps<typeof WorkspaceIntegrationsPlayground>, "children">;

  const connectionTo = (connectorId: string) => ({ ...STORY_CONNECTION, connectorId });
</script>

{#snippet page(world: World, connectorId: string = STORY_CONNECTOR.id)}
  <WorkspaceIntegrationsPlayground {...world}>
    <McpServerPage {connectorId} />
  </WorkspaceIntegrationsPlayground>
{/snippet}

<Story name="Loading">
  {@render page({ queryStates: { "mcpConnectors.workspace": "loading" } })}
</Story>

<Story name="Failed to load">
  {@render page({ queryStates: { "mcpConnectors.workspace": "error" } })}
</Story>

<Story name="Not found">{@render page({ mcpConnectors: [] })}</Story>

<Story name="Just added, connect your account">
  {@render page({ mcpConnectors: [STORY_CONNECTOR_NEW] }, STORY_CONNECTOR_NEW.id)}
</Story>

<Story name="Connected, tools not listed yet">
  {@render page(
    {
      mcpConnectors: [STORY_CONNECTOR_NEW],
      mcpConnections: [connectionTo(STORY_CONNECTOR_NEW.id)],
    },
    STORY_CONNECTOR_NEW.id,
  )}
</Story>

<Story name="Connected with tools">
  {@render page({ mcpConnectors: [STORY_CONNECTOR], mcpConnections: [STORY_CONNECTION] })}
</Story>

<Story name="Not connected, tools listed"
  >{@render page({ mcpConnectors: [STORY_CONNECTOR] })}</Story
>

<Story name="Connection expired">
  {@render page({ mcpConnectors: [STORY_CONNECTOR], mcpConnections: [STORY_CONNECTION_EXPIRED] })}
</Story>

<Story name="Tools need review">
  {@render page({ mcpConnectors: [STORY_CONNECTOR_REVIEW], mcpConnections: [STORY_CONNECTION] })}
</Story>

<Story name="Turned off">
  {@render page({ mcpConnectors: [STORY_CONNECTOR_OFF] }, STORY_CONNECTOR_OFF.id)}
</Story>

<Story name="Added by an app">
  {@render page(
    {
      mcpConnectors: [STORY_CONNECTOR_APP],
      mcpConnections: [connectionTo(STORY_CONNECTOR_APP.id)],
    },
    STORY_CONNECTOR_APP.id,
  )}
</Story>
