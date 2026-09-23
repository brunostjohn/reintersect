<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { fn } from "storybook/test";
  import { crossfade } from "svelte/transition";
  import FilterChip from "./FilterChip.svelte";

  const { Story } = defineMeta({ title: "Dashboard/Palette/Filter Chip" });
  const [send, receive] = crossfade({ duration: 200 });
  const onclick = fn();
</script>

<Story name="Selected">
  <div role="radiogroup" aria-label="Category">
    <FilterChip pressed={true} {onclick} {send} {receive}>Everything</FilterChip>
  </div>
</Story>

<Story name="Default">
  <div role="radiogroup" aria-label="Category">
    <FilterChip pressed={false} {onclick} {send} {receive}>Conversations</FilterChip>
  </div>
</Story>

<Story name="Group">
  <div role="radiogroup" aria-label="Category" class="flex items-center gap-1">
    <FilterChip pressed={true} {onclick} {send} {receive}>Everything</FilterChip>
    <FilterChip pressed={false} {onclick} {send} {receive}>Conversations</FilterChip>
    <FilterChip pressed={false} {onclick} {send} {receive}>Agents</FilterChip>
  </div>
</Story>
