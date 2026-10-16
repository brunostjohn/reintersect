<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppDomains from "./AppDomains.svelte";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import { STORY_APP, STORY_APP_ID, STORY_SELF_HOSTED_APP } from "./storyApps";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/App domains",
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Loading">
  <AppsStoryProvider app="loading">
    <AppDomains appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Failed to load">
  <AppsStoryProvider app="error">
    <AppDomains appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Empty">
  <AppsStoryProvider app={STORY_SELF_HOSTED_APP} appId={STORY_SELF_HOSTED_APP.id}>
    <AppDomains appId={STORY_SELF_HOSTED_APP.id} />
  </AppsStoryProvider>
</Story>

<Story name="Verified and pending">
  <AppsStoryProvider app={STORY_APP}>
    <AppDomains appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>
