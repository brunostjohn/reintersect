<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import TextReactionPlayground from "./TextReactionPlayground.svelte";
  import {
    DENSE_REACTIONS,
    ORPHANED_REACTIONS,
    POPULATED_REACTIONS,
    WHOLE_REACTIONS,
  } from "./textReactionStoryFixtures.ts";

  const { Story } = defineMeta({
    title: "Dashboard/Reactions/Text reaction popover",
    component: TextReactionPlayground,
    parameters: { layout: "centered" },
  });
</script>

<Story name="Open on a click" args={{ reactions: POPULATED_REACTIONS, open: true }} />

<Story name="Highlights at rest" args={{ reactions: POPULATED_REACTIONS }} />

<Story name="Dense text" args={{ reactions: DENSE_REACTIONS, dense: true }} />

<Story name="Empty" args={{ reactions: WHOLE_REACTIONS }} />

<Story name="Orphaned anchor" args={{ reactions: ORPHANED_REACTIONS, open: true }} />

<Story
  name="Mutation fails"
  args={{ reactions: POPULATED_REACTIONS, open: true, failMutations: true }}
/>

<Story name="Phone drawer (narrow viewport)" args={{ reactions: POPULATED_REACTIONS, tap: true }} />

<Story
  name="Light mode"
  parameters={{ darkMode: { current: "light" } }}
  args={{ reactions: POPULATED_REACTIONS, open: true }}
/>
