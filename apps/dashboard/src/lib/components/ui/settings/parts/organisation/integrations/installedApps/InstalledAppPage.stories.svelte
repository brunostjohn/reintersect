<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    STORY_APP_INSTALL,
    STORY_APP_INSTALL_BARE,
    STORY_APP_INSTALL_PAUSED,
    STORY_APP_INSTALL_RETIRED,
    STORY_APP_INSTALL_REVIEW,
  } from "$lib/components/ui/settings/parts/organisation/integrations/integrationStoryFixtures";
  import WorkspaceIntegrationsPlayground from "$lib/components/ui/settings/parts/organisation/integrations/WorkspaceIntegrationsPlayground.svelte";
  import InstalledAppPage from "./InstalledAppPage.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integrations/Installed app page",
    parameters: { layout: "fullscreen" },
  });

  type World = Omit<ComponentProps<typeof WorkspaceIntegrationsPlayground>, "children">;
</script>

{#snippet page(world: World, installId: string = STORY_APP_INSTALL.id)}
  <WorkspaceIntegrationsPlayground {...world}>
    <InstalledAppPage {installId} />
  </WorkspaceIntegrationsPlayground>
{/snippet}

<Story name="Loading">
  {@render page({ queryStates: { "appInstalls.workspace": "loading" } })}
</Story>

<Story name="Failed to load">
  {@render page({ queryStates: { "appInstalls.workspace": "error" } })}
</Story>

<Story name="Not installed">{@render page({ appInstalls: [] })}</Story>

<Story name="Installed">{@render page({ appInstalls: [STORY_APP_INSTALL] })}</Story>

<Story name="Needs review">{@render page({ appInstalls: [STORY_APP_INSTALL_REVIEW] })}</Story>

<Story name="Retired by its developer">
  {@render page({ appInstalls: [STORY_APP_INSTALL_RETIRED] }, STORY_APP_INSTALL_RETIRED.id)}
</Story>

<Story name="Events paused">
  {@render page({ appInstalls: [STORY_APP_INSTALL_PAUSED] }, STORY_APP_INSTALL_PAUSED.id)}
</Story>

<Story name="No access requested">
  {@render page({ appInstalls: [STORY_APP_INSTALL_BARE] }, STORY_APP_INSTALL_BARE.id)}
</Story>

<Story name="Manifest unreadable">
  {@render page({
    appInstalls: [
      { ...STORY_APP_INSTALL, version: { ...STORY_APP_INSTALL.version, manifest: { blocks: 3 } } },
    ],
  })}
</Story>
