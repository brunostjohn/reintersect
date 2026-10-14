<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CirclePeekHintPlayground from "./CirclePeekHintPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Peek hint",
    component: CirclePeekHintPlayground,
  });
</script>

<Story name="Peeking at a public circle" />
<Story name="Joined, no hint" args={{ state: "joined" }} />
<Story name="Private circle, no hint" args={{ state: "private" }} />
<Story name="Loading, no hint" args={{ state: "loading" }} />
