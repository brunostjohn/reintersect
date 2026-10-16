<script module lang="ts">
  import type { WorkspaceMcpConnector } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    STORY_CONNECTOR,
    STORY_CONNECTOR_APP,
    STORY_CONNECTOR_OFF,
  } from "$lib/components/ui/settings/parts/organisation/integrations/integrationStoryFixtures";
  import WorkspaceIntegrationsPlayground from "$lib/components/ui/settings/parts/organisation/integrations/WorkspaceIntegrationsPlayground.svelte";
  import McpServerSettings from "./McpServerSettings.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integrations/MCP server settings",
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet settings(connector: WorkspaceMcpConnector, removing = false)}
  <WorkspaceIntegrationsPlayground>
    <div class="mx-auto max-w-[704px] space-y-4 p-6">
      <McpServerSettings {connector} {removing} onremove={() => undefined} />
    </div>
  </WorkspaceIntegrationsPlayground>
{/snippet}

<Story name="Available">{@render settings(STORY_CONNECTOR)}</Story>

<Story name="Turned off">{@render settings(STORY_CONNECTOR_OFF)}</Story>

<Story name="Removing">{@render settings(STORY_CONNECTOR, true)}</Story>

<Story name="Added by an app">{@render settings(STORY_CONNECTOR_APP)}</Story>
