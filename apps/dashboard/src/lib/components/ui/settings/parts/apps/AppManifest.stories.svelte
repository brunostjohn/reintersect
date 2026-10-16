<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppManifest from "./AppManifest.svelte";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import {
    STORY_APP,
    STORY_APP_ID,
    STORY_SELF_HOSTED_APP,
    STORY_UNREADABLE_APP,
  } from "./storyApps";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/App manifest",
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Loading">
  <AppsStoryProvider app="loading">
    <AppManifest appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Failed to load">
  <AppsStoryProvider app="error">
    <AppManifest appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="No versions yet">
  <AppsStoryProvider app={STORY_SELF_HOSTED_APP} appId={STORY_SELF_HOSTED_APP.id}>
    <AppManifest appId={STORY_SELF_HOSTED_APP.id} />
  </AppsStoryProvider>
</Story>

<Story name="Published manifest">
  <AppsStoryProvider app={STORY_APP}>
    <AppManifest appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Unreadable manifest">
  <AppsStoryProvider app={STORY_UNREADABLE_APP}>
    <AppManifest appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>
