<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import TextAnchorMenuItemsStoryHarness from "./TextAnchorMenuItemsStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Text reactions/Text anchor menu items",
    component: TextAnchorMenuItemsStoryHarness,
    parameters: {
      layout: "fullscreen",
      docs: {
        description: {
          component:
            "The harness selects the bold phrase and opens the context menu over it on mount. Right-click the bold phrase to reopen the menu after it closes.",
        },
      },
    },
  });
</script>

<Story name="With a selection" args={{ selection: true }} />

<Story name="Without a selection" args={{ selection: false }} />

<Story
  name="Without a quote composer"
  args={{ selection: true, quoteComposer: false }}
  parameters={{
    docs: {
      description: { story: "The surface offers no quote, so only React to this shows." },
    },
  }}
/>
