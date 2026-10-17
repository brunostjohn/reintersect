<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppLogo from "./AppLogo.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Apps/App logo",
    component: AppLogo,
    args: { appId: "app-hubble", name: "Hubble", iconAssetId: null, size: "hero" },
  });
</script>

<Story name="No icon" />

<Story name="Icon" args={{ iconAssetId: "https://picsum.photos/seed/hubble-app/128" }} />

<Story name="Broken icon" args={{ iconAssetId: "apps/app-hubble/missing-icon.png" }} />

<Story
  name="Rendered icon without renditions falls back to the original"
  args={{ iconAssetId: "apps/app-hubble/missing-icon.png", iconTransformedAt: 1 }}
/>

<Story name="Sizes" asChild>
  <div class="flex items-end gap-4 p-6">
    <AppLogo appId="app-hubble" name="Hubble" iconAssetId={null} size="row" />
    <AppLogo appId="app-hubble" name="Hubble" iconAssetId={null} size="list" />
    <AppLogo appId="app-hubble" name="Hubble" iconAssetId={null} size="header" />
    <AppLogo appId="app-hubble" name="Hubble" iconAssetId={null} size="toast" />
    <AppLogo appId="app-hubble" name="Hubble" iconAssetId={null} size="hero" />
  </div>
</Story>
