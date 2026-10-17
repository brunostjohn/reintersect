<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppOverview from "./AppOverview.svelte";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import {
    STORY_APP,
    STORY_APP_ID,
    STORY_ARCHIVED_APP,
    STORY_GITHUB_TARGET_READY,
    STORY_SELF_HOSTED_APP,
    STORY_STORED_SOURCE_APP,
  } from "./storyApps";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/App overview",
    parameters: { layout: "fullscreen" },
  });

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
</script>

<Story name="Loading">
  <AppsStoryProvider app="loading">
    <AppOverview appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Failed to load">
  <AppsStoryProvider app="error">
    <AppOverview appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Not found">
  <AppsStoryProvider app="notFound">
    <AppOverview appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Hosted app">
  <AppsStoryProvider app={STORY_APP}>
    <AppOverview appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Hosted app with its source stored by Reintersect">
  <AppsStoryProvider app={STORY_STORED_SOURCE_APP} githubTarget={STORY_GITHUB_TARGET_READY}>
    <AppOverview appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="New self-hosted app">
  <AppsStoryProvider app={STORY_SELF_HOSTED_APP} appId={STORY_SELF_HOSTED_APP.id}>
    <AppOverview appId={STORY_SELF_HOSTED_APP.id} />
  </AppsStoryProvider>
</Story>

<Story name="Archived">
  <AppsStoryProvider app={STORY_ARCHIVED_APP}>
    <AppOverview appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Hosted app on a phone" globals={PHONE_VIEWPORT}>
  <AppsStoryProvider app={STORY_APP}>
    <AppOverview appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>
