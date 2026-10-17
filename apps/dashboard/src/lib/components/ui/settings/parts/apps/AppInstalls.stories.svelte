<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import AppInstalls from "./AppInstalls.svelte";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import {
    STORY_APP,
    STORY_APP_ID,
    STORY_DEV_INSTALL_ONLY_APP,
    STORY_SELF_HOSTED_APP,
    STORY_UNINSTALLED_APP,
  } from "./storyApps";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/App installs",
    parameters: { layout: "fullscreen" },
  });

  const installAction = (canvasElement: HTMLElement) =>
    within(canvasElement).queryByRole("link", { name: "Install in this workspace" });

  const expectInstallLink = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(installAction(canvasElement)).toHaveAttribute(
      "href",
      expect.stringContaining(`/apps/install?app=${STORY_APP_ID}`),
    );
  };

  const expectReason =
    (reason: string) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      await expect(within(canvasElement).getByText(reason)).toBeVisible();
      await expect(installAction(canvasElement)).toBeNull();
    };

  const expectNoInstallAction = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(installAction(canvasElement)).toBeNull();
  };
</script>

<Story name="Loading">
  <AppsStoryProvider app="loading">
    <AppInstalls appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Failed to load">
  <AppsStoryProvider app="error">
    <AppInstalls appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story
  name="Empty"
  play={expectReason("Deploy to production first. Only published versions can be installed here.")}
>
  <AppsStoryProvider app={STORY_SELF_HOSTED_APP} appId={STORY_SELF_HOSTED_APP.id}>
    <AppInstalls appId={STORY_SELF_HOSTED_APP.id} />
  </AppsStoryProvider>
</Story>

<Story name="Empty with install action" play={expectInstallLink}>
  <AppsStoryProvider app={STORY_UNINSTALLED_APP} memberRole="admin">
    <AppInstalls appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story
  name="Empty for a member"
  play={expectReason("Only owners and admins of this workspace can install it.")}
>
  <AppsStoryProvider app={STORY_UNINSTALLED_APP} memberRole="member">
    <AppInstalls appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Dev install only" play={expectInstallLink}>
  <AppsStoryProvider app={STORY_DEV_INSTALL_ONLY_APP}>
    <AppInstalls appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>

<Story name="Workspace and dev installs" play={expectNoInstallAction}>
  <AppsStoryProvider app={STORY_APP}>
    <AppInstalls appId={STORY_APP_ID} />
  </AppsStoryProvider>
</Story>
