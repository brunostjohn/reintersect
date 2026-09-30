<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CircleIntegrationsPlayground from "./CircleIntegrationsPlayground.svelte";
  import CircleSettingsGeneral from "./CircleSettingsGeneral.svelte";
  import CircleSettingsSkeleton from "./CircleSettingsSkeleton.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle general",
    component: CircleSettingsGeneral,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Populated" asChild>
  <CircleIntegrationsPlayground bannerImage="storybook/banners/design-systems.png">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Empty" asChild>
  <CircleIntegrationsPlayground>
    <CircleSettingsGeneral slug="design-systems" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Image error" asChild>
  <CircleIntegrationsPlayground bannerImage="storybook/banners/missing.png">
    <CircleSettingsGeneral slug="design-systems" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Loading" asChild>
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="general" />
  </div>
</Story>
