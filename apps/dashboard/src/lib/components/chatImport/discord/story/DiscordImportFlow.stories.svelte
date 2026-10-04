<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DiscordImportFlowPlayground from "./DiscordImportFlowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Flows/Discord import",
    component: DiscordImportFlowPlayground,
    parameters: {
      layout: "fullscreen",
      sveltekit_experimental: {
        state: {
          page: { url: new URL("https://app.reintersect.com/onboarding/discord?from=settings") },
        },
      },
    },
  });
</script>

<Story name="Playthrough (add the bot)" args={{ scenario: "bot" }} />

<Story name="Playthrough (upload an export)" args={{ scenario: "archive" }} />

<Story name="Everything goes wrong" args={{ scenario: "chaos" }} />
