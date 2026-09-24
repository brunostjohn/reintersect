<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SuggestionScrollArea from "./SuggestionScrollArea.svelte";

  const { Story } = defineMeta({ title: "Tiptap/Suggestions/Scroll area" });
</script>

{#snippet rows(count: number)}
  <SuggestionScrollArea class="max-h-40 w-56 rounded-xl border bg-primary-foreground p-1">
    {#each Array(count) as _, index (index)}
      <div class="px-2 py-3 text-sm text-primary">Suggestion {index + 1}</div>
    {/each}
  </SuggestionScrollArea>
{/snippet}

<Story name="Overflow keeps scrollbar visible">{@render rows(12)}</Story>
<Story name="Fitting content hides scrollbar">{@render rows(2)}</Story>
<Story name="Empty">{@render rows(0)}</Story>
