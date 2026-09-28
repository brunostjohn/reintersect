<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SlackImportFlowPlayground from "./SlackImportFlowPlayground.svelte";
  import SlackStoryboardPlayground from "./SlackStoryboardPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Flows/Slack import",
    component: SlackImportFlowPlayground,
    parameters: {
      layout: "fullscreen",
      sveltekit_experimental: {
        state: {
          page: { url: new URL("https://app.reintersect.com/onboarding/slack?from=settings") },
        },
      },
    },
  });
</script>

<Story name="Playthrough (connect Slack)" args={{ scenario: "connect" }} />

<Story name="Playthrough (upload an export)" args={{ scenario: "export" }} />

<Story name="Large workspace" args={{ scenario: "large" }} />

<Story name="Everything goes wrong" args={{ scenario: "chaos" }} />

<Story asChild name="Storyboard">
  <SlackStoryboardPlayground />
</Story>
