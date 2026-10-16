<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppInstalls from "./AppInstalls.svelte";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import { STORY_APP, STORY_APP_ID, STORY_SELF_HOSTED_APP } from "./storyApps";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/App installs",
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Loading">
  <AppsStoryProvider app="loading">
    <AppInstalls appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Failed to load">
  <AppsStoryProvider app="error">
    <AppInstalls appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Empty">
  <AppsStoryProvider app={STORY_SELF_HOSTED_APP} appId={STORY_SELF_HOSTED_APP.id}>
    <AppInstalls appId={STORY_SELF_HOSTED_APP.id} />
  </AppsStoryProvider>
</Story>

<Story name="Workspace and dev installs">
  <AppsStoryProvider app={STORY_APP}>
    <AppInstalls appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>
