<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppEnvironment from "./AppEnvironment.svelte";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import { STORY_APP, STORY_APP_ID, STORY_ARCHIVED_APP, STORY_ENV_VARS } from "./storyApps";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/App environment",
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Loading">
  <AppsStoryProvider app={STORY_APP} envVars="loading">
    <AppEnvironment appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Failed to load">
  <AppsStoryProvider app={STORY_APP} envVars="error">
    <AppEnvironment appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Empty with required variables">
  <AppsStoryProvider app={STORY_APP} envVars={[]}>
    <AppEnvironment appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Populated">
  <AppsStoryProvider app={STORY_APP} envVars={STORY_ENV_VARS}>
    <AppEnvironment appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Archived">
  <AppsStoryProvider app={STORY_ARCHIVED_APP} envVars={STORY_ENV_VARS}>
    <AppEnvironment appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>
