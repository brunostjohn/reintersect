<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    STORY_CONNECTOR,
    STORY_CONNECTOR_APP,
    STORY_CONNECTOR_NEW,
    STORY_CONNECTOR_OFF,
    STORY_CONNECTOR_REVIEW,
  } from "$lib/components/ui/settings/parts/organisation/integrations/integrationStoryFixtures";
  import WorkspaceIntegrationsPlayground from "$lib/components/ui/settings/parts/organisation/integrations/WorkspaceIntegrationsPlayground.svelte";
  import McpServersSection from "./McpServersSection.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integrations/MCP servers section",
    parameters: { layout: "fullscreen" },
  });

  type World = Omit<ComponentProps<typeof WorkspaceIntegrationsPlayground>, "children">;

  const REVIEW_ROW = {
    ...STORY_CONNECTOR_REVIEW,
    id: "connector-github",
    slug: "github",
    name: "GitHub",
    url: "https://api.githubcopilot.com/mcp",
    issuer: "https://github.com",
  };
</script>

{#snippet section(world: World, adding = false)}
  <WorkspaceIntegrationsPlayground {...world}>
    <div class="mx-auto max-w-[704px] p-6"><McpServersSection {adding} /></div>
  </WorkspaceIntegrationsPlayground>
{/snippet}

<Story name="Loading">
  {@render section({ queryStates: { "mcpConnectors.workspace": "loading" } })}
</Story>

<Story name="Failed to load">
  {@render section({ queryStates: { "mcpConnectors.workspace": "error" } })}
</Story>

<Story name="Empty">{@render section({})}</Story>

<Story name="Adding a server">{@render section({}, true)}</Story>

<Story name="Servers">
  {@render section({
    mcpConnectors: [
      STORY_CONNECTOR,
      REVIEW_ROW,
      STORY_CONNECTOR_NEW,
      STORY_CONNECTOR_OFF,
      STORY_CONNECTOR_APP,
    ],
  })}
</Story>

<Story name="Adding with servers listed">
  {@render section({ mcpConnectors: [STORY_CONNECTOR] }, true)}
</Story>
