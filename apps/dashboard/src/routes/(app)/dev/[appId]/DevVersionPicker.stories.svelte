<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DevVersionPicker from "./DevVersionPicker.svelte";
  import {
    STORY_DEV_CURRENT_VERSION,
    STORY_DEV_PULL_REQUEST_VERSION_ID,
    STORY_DEV_VERSIONS,
  } from "./devStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Developer apps/Playground version",
    component: DevVersionPicker,
    parameters: { layout: "padded" },
    args: {
      current: STORY_DEV_CURRENT_VERSION,
      versions: STORY_DEV_VERSIONS,
      switching: false,
      failed: false,
      onSwitch: () => undefined,
    },
  });
</script>

<Story name="Several versions" />

<Story name="One version" args={{ versions: STORY_DEV_VERSIONS.slice(2, 3) }} />

<Story
  name="Link to a pull request preview"
  args={{ linkedVersionId: STORY_DEV_PULL_REQUEST_VERSION_ID }}
/>

<Story name="Link to a version that's gone" args={{ linkedVersionId: "version_story_2" }} />

<Story
  name="Switching"
  args={{ linkedVersionId: STORY_DEV_PULL_REQUEST_VERSION_ID, switching: true }}
/>

<Story name="Switch failed" args={{ failed: true }} />
