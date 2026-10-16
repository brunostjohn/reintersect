<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import AppVersions from "./AppVersions.svelte";
  import { STORY_APP, STORY_APP_ID, STORY_SELF_HOSTED_APP } from "./storyApps";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/App versions",
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Loading">
  <AppsStoryProvider app="loading">
    <AppVersions appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Failed to load">
  <AppsStoryProvider app="error">
    <AppVersions appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Empty">
  <AppsStoryProvider app={STORY_SELF_HOSTED_APP} appId={STORY_SELF_HOSTED_APP.id}>
    <AppVersions appId={STORY_SELF_HOSTED_APP.id} />
  </AppsStoryProvider>
</Story>

<Story name="Hosted with GitHub deploys">
  <AppsStoryProvider app={STORY_APP}>
    <AppVersions appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>
