<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import DeveloperApps from "./DeveloperApps.svelte";
  import { STORY_APP_LIST } from "./storyApps";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/App list",
    parameters: { layout: "fullscreen" },
  });

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const openCreateDialog = async () => {
    const body = within(document.body);

    await userEvent.click(await body.findByRole("button", { name: "New app" }));
  };

  const chooseSelfHosted = async () => {
    const body = within(document.body);

    await openCreateDialog();
    await userEvent.type(await body.findByLabelText("Name"), "Linear Triage");
    await userEvent.click(await body.findByText("Self-hosted"));
  };
</script>

<Story name="Loading">
  <AppsStoryProvider apps="loading">
    <DeveloperApps />
  </AppsStoryProvider>
</Story>

<Story name="Failed to load">
  <AppsStoryProvider apps="error">
    <DeveloperApps />
  </AppsStoryProvider>
</Story>

<Story name="Empty">
  <AppsStoryProvider apps={[]}>
    <DeveloperApps />
  </AppsStoryProvider>
</Story>

<Story name="Populated">
  <AppsStoryProvider apps={STORY_APP_LIST}>
    <DeveloperApps />
  </AppsStoryProvider>
</Story>

<Story name="Populated on a phone" globals={PHONE_VIEWPORT}>
  <AppsStoryProvider apps={STORY_APP_LIST}>
    <DeveloperApps />
  </AppsStoryProvider>
</Story>

<Story name="Create dialog" play={openCreateDialog}>
  <AppsStoryProvider apps={STORY_APP_LIST}>
    <DeveloperApps />
  </AppsStoryProvider>
</Story>

<Story name="Create dialog self-hosted" play={chooseSelfHosted}>
  <AppsStoryProvider apps={[]}>
    <DeveloperApps />
  </AppsStoryProvider>
</Story>
