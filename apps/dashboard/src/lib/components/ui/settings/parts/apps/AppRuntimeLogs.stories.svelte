<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppRuntimeLogs from "./AppRuntimeLogs.svelte";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import { STORY_APP, STORY_APP_ID, STORY_LOGS, STORY_SELF_HOSTED_APP } from "./storyApps";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/App logs",
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Loading">
  <AppsStoryProvider app={STORY_APP} logs="loading">
    <AppRuntimeLogs appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Failed to load">
  <AppsStoryProvider app={STORY_APP} logs="error">
    <AppRuntimeLogs appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Empty">
  <AppsStoryProvider app={STORY_APP} logs={[]}>
    <AppRuntimeLogs appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Populated">
  <AppsStoryProvider app={STORY_APP} logs={STORY_LOGS}>
    <AppRuntimeLogs appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Self-hosted app">
  <AppsStoryProvider app={STORY_SELF_HOSTED_APP} appId={STORY_SELF_HOSTED_APP.id}>
    <AppRuntimeLogs appId={STORY_SELF_HOSTED_APP.id} />
  </AppsStoryProvider>
</Story>
