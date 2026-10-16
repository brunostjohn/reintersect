<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppDeliveries from "./AppDeliveries.svelte";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import {
    STORY_APP,
    STORY_APP_ID,
    STORY_DELIVERIES,
    STORY_EMPTY_DELIVERIES,
    STORY_PAUSED_DELIVERIES,
  } from "./storyApps";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/App deliveries",
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Loading">
  <AppsStoryProvider app={STORY_APP} deliveries="loading">
    <AppDeliveries appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Failed to load">
  <AppsStoryProvider app={STORY_APP} deliveries="error">
    <AppDeliveries appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Empty">
  <AppsStoryProvider app={STORY_APP} deliveries={STORY_EMPTY_DELIVERIES}>
    <AppDeliveries appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Populated">
  <AppsStoryProvider app={STORY_APP} deliveries={STORY_DELIVERIES}>
    <AppDeliveries appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Paused installs">
  <AppsStoryProvider app={STORY_APP} deliveries={STORY_PAUSED_DELIVERIES}>
    <AppDeliveries appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>
