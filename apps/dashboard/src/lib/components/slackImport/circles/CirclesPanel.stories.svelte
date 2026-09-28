<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CirclesPanelStoryHarness from "./CirclesPanelStoryHarness.svelte";
  import { STORY_FOLDED_CHANNELS } from "./circlesStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Circles panel",
    component: CirclesPanelStoryHarness,
    parameters: {
      sveltekit_experimental: {
        state: {
          page: { url: new URL("https://app.reintersect.com/onboarding/slack?step=circles") },
        },
      },
    },
  });
</script>

<Story name="Grouping" args={{ state: "working" }} />

<Story name="Failed" args={{ state: "failed" }} />

<Story name="Empty" args={{ state: "empty" }} />

<Story name="Populated" args={{ state: "populated" }} />

<Story name="Reviewing" args={{ state: "reviewing" }} />

<Story
  name="Phone width"
  args={{ state: "populated" }}
  globals={{ viewport: { value: "mobile2", isRotated: false } }}
/>

<Story name="With folds" args={{ state: "populated", channels: STORY_FOLDED_CHANNELS }} />

<Story name="Reviewing with folds" args={{ state: "reviewing", channels: STORY_FOLDED_CHANNELS }} />

<Story
  name="Phone width with folds"
  args={{ state: "populated", channels: STORY_FOLDED_CHANNELS }}
  globals={{ viewport: { value: "mobile2", isRotated: false } }}
/>
