<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppOverview from "./AppOverview.svelte";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import {
    STORY_APP,
    STORY_APP_ID,
    STORY_ARCHIVED_APP,
    STORY_CODE_ICON_APP,
    STORY_UPLOADED_ICON_APP,
  } from "./storyApps";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/App icon",
    parameters: { layout: "fullscreen" },
  });

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
</script>

<Story name="Set in code">
  <AppsStoryProvider app={STORY_CODE_ICON_APP}>
    <AppOverview appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Set in code on a phone" globals={PHONE_VIEWPORT}>
  <AppsStoryProvider app={STORY_CODE_ICON_APP}>
    <AppOverview appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Uploaded in Settings">
  <AppsStoryProvider app={STORY_UPLOADED_ICON_APP}>
    <AppOverview appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="No icon yet">
  <AppsStoryProvider app={STORY_APP}>
    <AppOverview appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Archived">
  <AppsStoryProvider app={STORY_ARCHIVED_APP}>
    <AppOverview appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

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
