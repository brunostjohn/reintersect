<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    STORY_CONNECTOR,
    STORY_CONNECTOR_LOOKALIKE,
    STORY_CONNECTOR_NEW,
    STORY_CONNECTOR_OFF,
  } from "$lib/components/ui/settings/parts/organisation/integrations/integrationStoryFixtures";
  import McpServerHeader from "./McpServerHeader.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integrations/MCP server header",
  });

  type HeaderProps = Pick<
    ComponentProps<typeof McpServerHeader>,
    "connector" | "connectionState"
  > & { readonly disconnecting?: boolean };
</script>

{#snippet header({ connector, connectionState, disconnecting = false }: HeaderProps)}
  <McpServerHeader {connector} {connectionState} {disconnecting} ondisconnect={() => undefined} />
{/snippet}

<Story name="Loading">
  <div class="mx-auto max-w-[704px] p-6">
    {@render header({ connector: null, connectionState: "none" })}
  </div>
</Story>

<Story name="Connect your account">
  <div class="mx-auto max-w-[704px] p-6">
    {@render header({ connector: STORY_CONNECTOR_NEW, connectionState: "none" })}
  </div>
</Story>

<Story name="Connected">
  <div class="mx-auto max-w-[704px] p-6">
    {@render header({ connector: STORY_CONNECTOR, connectionState: "connected" })}
  </div>
</Story>

<Story name="Disconnecting">
  <div class="mx-auto max-w-[704px] p-6">
    {@render header({
      connector: STORY_CONNECTOR,
      connectionState: "connected",
      disconnecting: true,
    })}
  </div>
</Story>

<Story name="Connection expired">
  <div class="mx-auto max-w-[704px] p-6">
    {@render header({ connector: STORY_CONNECTOR, connectionState: "expired" })}
  </div>
</Story>

<Story name="Turned off">
  <div class="mx-auto max-w-[704px] p-6">
    {@render header({ connector: STORY_CONNECTOR_OFF, connectionState: "none" })}
  </div>
</Story>

<Story name="Turned off, still connected">
  <div class="mx-auto max-w-[704px] p-6">
    {@render header({ connector: STORY_CONNECTOR_OFF, connectionState: "connected" })}
  </div>
</Story>

<Story name="Sign-in on another domain">
  <div class="mx-auto max-w-[704px] p-6">
    {@render header({ connector: STORY_CONNECTOR_LOOKALIKE, connectionState: "none" })}
  </div>
</Story>

<Story name="Sign-in on another domain, narrow">
  <div class="max-w-[360px] p-4">
    {@render header({ connector: STORY_CONNECTOR_LOOKALIKE, connectionState: "none" })}
  </div>
</Story>

<Story name="Narrow">
  <div class="max-w-[360px] p-4">
    {@render header({ connector: STORY_CONNECTOR_NEW, connectionState: "none" })}
  </div>
</Story>

<Story name="Connection expired, narrow">
  <div class="max-w-[360px] p-4">
    {@render header({ connector: STORY_CONNECTOR, connectionState: "expired" })}
  </div>
</Story>
