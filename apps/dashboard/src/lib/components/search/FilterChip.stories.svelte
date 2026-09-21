<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { fn } from "storybook/test";
  import { crossfade } from "svelte/transition";
  import FilterChip from "./FilterChip.svelte";

  const { Story } = defineMeta({ title: "Dashboard/Search/Filter Chip" });
  const [send, receive] = crossfade({ duration: 200 });
  const onclick = fn();
</script>

<Story name="Selected">
  <FilterChip pressed={true} {onclick} {send} {receive}>Everything</FilterChip>
</Story>

<Story name="Default">
  <FilterChip pressed={false} {onclick} {send} {receive}>Conversations</FilterChip>
</Story>
