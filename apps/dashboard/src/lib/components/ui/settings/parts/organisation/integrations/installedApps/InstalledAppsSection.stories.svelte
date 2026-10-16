<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    STORY_APP_INSTALL,
    STORY_APP_INSTALL_PAUSED,
    STORY_APP_INSTALL_RETIRED,
    STORY_APP_INSTALL_REVIEW,
  } from "$lib/components/ui/settings/parts/organisation/integrations/integrationStoryFixtures";
  import WorkspaceIntegrationsPlayground from "$lib/components/ui/settings/parts/organisation/integrations/WorkspaceIntegrationsPlayground.svelte";
  import InstalledAppsSection from "./InstalledAppsSection.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integrations/Apps section",
    parameters: { layout: "fullscreen" },
  });

  type World = Omit<ComponentProps<typeof WorkspaceIntegrationsPlayground>, "children">;
</script>

{#snippet section(world: World)}
  <WorkspaceIntegrationsPlayground {...world}>
    <div class="mx-auto max-w-[704px] p-6"><InstalledAppsSection /></div>
  </WorkspaceIntegrationsPlayground>
{/snippet}

<Story name="Loading">
  {@render section({ queryStates: { "appInstalls.workspace": "loading" } })}
</Story>

<Story name="Failed to load">
  {@render section({ queryStates: { "appInstalls.workspace": "error" } })}
</Story>

<Story name="Empty">{@render section({})}</Story>

<Story name="Installed">{@render section({ appInstalls: [STORY_APP_INSTALL] })}</Story>

<Story name="Needs review, retired and paused">
  {@render section({
    appInstalls: [STORY_APP_INSTALL_REVIEW, STORY_APP_INSTALL_RETIRED, STORY_APP_INSTALL_PAUSED],
  })}
</Story>
