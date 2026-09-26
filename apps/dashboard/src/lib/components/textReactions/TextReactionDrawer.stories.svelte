<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import TextReactionPlayground from "./TextReactionPlayground.svelte";
  import { POPULATED_REACTIONS, SHIP_ANCHOR, storyReaction } from "./textReactionStoryFixtures.ts";

  const SINGLE_REACTOR = [
    storyReaction({ id: "r1", person: "alex", emoji: "🚀", anchor: SHIP_ANCHOR }),
  ];

  const { Story } = defineMeta({
    title: "Dashboard/Reactions/Text reaction drawer",
    component: TextReactionPlayground,
    parameters: {
      layout: "fullscreen",
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
        },
      },
    },
    globals: { viewport: { value: "phone390", isRotated: false } },
  });
</script>

<Story name="Open with two emoji rows" args={{ reactions: POPULATED_REACTIONS, tap: true }} />

<Story name="Open with one reactor" args={{ reactions: SINGLE_REACTOR, tap: true }} />

<Story name="Closed" args={{ reactions: POPULATED_REACTIONS }} />

<Story
  name="Light mode"
  parameters={{ darkMode: { current: "light" } }}
  args={{ reactions: POPULATED_REACTIONS, tap: true }}
/>
