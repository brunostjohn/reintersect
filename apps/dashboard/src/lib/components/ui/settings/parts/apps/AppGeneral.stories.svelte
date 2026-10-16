<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppGeneral from "./AppGeneral.svelte";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import {
    STORY_APP,
    STORY_APP_ID,
    STORY_ARCHIVED_APP,
    STORY_SELF_HOSTED_APP,
    STORY_VERSIONS,
  } from "./storyApps";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/App details",
    parameters: { layout: "fullscreen" },
  });

  const STORY_UNSYNCED_APP = { ...STORY_APP, versions: [] };
  const STORY_SYNCED_SELF_HOSTED_APP = { ...STORY_SELF_HOSTED_APP, versions: STORY_VERSIONS };
</script>

<Story name="Loading">
  <AppsStoryProvider app="loading">
    <AppGeneral appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Failed to load">
  <AppsStoryProvider app="error">
    <AppGeneral appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Not found">
  <AppsStoryProvider app="notFound">
    <AppGeneral appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Hosted app">
  <AppsStoryProvider app={STORY_APP}>
    <AppGeneral appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Hosted app before its first deploy">
  <AppsStoryProvider app={STORY_UNSYNCED_APP}>
    <AppGeneral appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Self-hosted without redirect URIs">
  <AppsStoryProvider app={STORY_SELF_HOSTED_APP} appId={STORY_SELF_HOSTED_APP.id}>
    <AppGeneral appId={STORY_SELF_HOSTED_APP.id} />
  </AppsStoryProvider>
</Story>

<Story name="Self-hosted after its first sync">
  <AppsStoryProvider app={STORY_SYNCED_SELF_HOSTED_APP} appId={STORY_SELF_HOSTED_APP.id}>
    <AppGeneral appId={STORY_SELF_HOSTED_APP.id} />
  </AppsStoryProvider>
</Story>

<Story name="Archived">
  <AppsStoryProvider app={STORY_ARCHIVED_APP}>
    <AppGeneral appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>
