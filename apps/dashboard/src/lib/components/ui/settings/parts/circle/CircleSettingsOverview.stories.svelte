<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CircleIntegrationsPlayground from "./CircleIntegrationsPlayground.svelte";
  import CircleSettingsOverview from "./CircleSettingsOverview.svelte";
  import CircleSettingsSkeleton from "./CircleSettingsSkeleton.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle settings",
    parameters: { layout: "fullscreen" },
  });

  const SLUG = "design-systems";
</script>

<Story name="Overview">
  <CircleIntegrationsPlayground>
    <CircleSettingsOverview slug={SLUG} />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Overview loading">
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="overview" />
  </div>
</Story>
