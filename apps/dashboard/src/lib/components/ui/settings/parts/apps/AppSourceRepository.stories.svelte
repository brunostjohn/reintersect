<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppSourceRepositoryStory from "./AppSourceRepositoryStory.svelte";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import {
    STORY_APP,
    STORY_ARCHIVED_SOURCE_APP,
    STORY_GITHUB_SOURCE_APP,
    STORY_GITHUB_TARGET_READY,
    STORY_GITHUB_TARGET_UNAVAILABLE,
    STORY_MOVE_FAILED_SOURCE_APP,
    STORY_MOVING_SOURCE_APP,
    STORY_STORED_SOURCE_APP,
    STORY_UNSAVED_SOURCE_APP,
  } from "./storyApps";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/Source code",
    parameters: { layout: "fullscreen" },
  });

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
</script>

<Story name="Checking GitHub">
  <AppsStoryProvider app={STORY_STORED_SOURCE_APP} githubTarget="loading">
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="Couldn't check GitHub">
  <AppsStoryProvider app={STORY_STORED_SOURCE_APP} githubTarget="error">
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="No source repository">
  <AppsStoryProvider app={STORY_APP}>
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="Stored by Reintersect">
  <AppsStoryProvider app={STORY_STORED_SOURCE_APP} githubTarget={STORY_GITHUB_TARGET_READY}>
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="Nothing saved yet">
  <AppsStoryProvider app={STORY_UNSAVED_SOURCE_APP} githubTarget={STORY_GITHUB_TARGET_READY}>
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="On GitHub">
  <AppsStoryProvider app={STORY_GITHUB_SOURCE_APP}>
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="Moving">
  <AppsStoryProvider app={STORY_MOVING_SOURCE_APP} githubTarget={STORY_GITHUB_TARGET_READY}>
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="Move failed">
  <AppsStoryProvider app={STORY_MOVE_FAILED_SOURCE_APP} githubTarget={STORY_GITHUB_TARGET_READY}>
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="Install the Repositories app">
  <AppsStoryProvider
    app={STORY_STORED_SOURCE_APP}
    githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.appNotInstalled}
  >
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="Approve new permissions">
  <AppsStoryProvider
    app={STORY_STORED_SOURCE_APP}
    githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.missingPermission}
  >
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="Repositories app suspended">
  <AppsStoryProvider
    app={STORY_STORED_SOURCE_APP}
    githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.suspended}
  >
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="Only selected repositories">
  <AppsStoryProvider
    app={STORY_STORED_SOURCE_APP}
    githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.selectedRepositories}
  >
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="GitHub not connected">
  <AppsStoryProvider
    app={STORY_STORED_SOURCE_APP}
    githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.notConnected}
  >
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="GitHub not connected, member">
  <AppsStoryProvider
    app={STORY_STORED_SOURCE_APP}
    githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.notConnected}
    memberRole="member"
  >
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="Personal GitHub account">
  <AppsStoryProvider
    app={STORY_STORED_SOURCE_APP}
    githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.notOrganization}
  >
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="GitHub repositories not set up">
  <AppsStoryProvider
    app={STORY_STORED_SOURCE_APP}
    githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.notConfigured}
  >
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="GitHub unreachable">
  <AppsStoryProvider
    app={STORY_STORED_SOURCE_APP}
    githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.unreachable}
  >
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="Archived app">
  <AppsStoryProvider app={STORY_ARCHIVED_SOURCE_APP}>
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="Stored by Reintersect on a phone" globals={PHONE_VIEWPORT}>
  <AppsStoryProvider app={STORY_STORED_SOURCE_APP} githubTarget={STORY_GITHUB_TARGET_READY}>
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>

<Story name="Install the Repositories app on a phone" globals={PHONE_VIEWPORT}>
  <AppsStoryProvider
    app={STORY_STORED_SOURCE_APP}
    githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.appNotInstalled}
  >
    <AppSourceRepositoryStory />
  </AppsStoryProvider>
</Story>
