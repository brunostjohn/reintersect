<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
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

<Story
  name="Overflow keeps scrollbar visible"
  play={async ({ canvasElement }) => {
  await waitFor(() => {
    const content = canvasElement.querySelector("[data-suggestion-content]");
    if (!content) throw new Error("Missing suggestion content");
    expect(canvasElement.querySelector("[data-scroll-area-scrollbar]")).not.toBeNull();
    expect(getComputedStyle(content).paddingRight).toBe("8px");
  });
}}
  >{@render rows(12)}</Story
>
<Story
  name="Fitting content hides scrollbar"
  play={async ({ canvasElement }) => {
  await waitFor(() => {
    const content = canvasElement.querySelector("[data-suggestion-content]");
    if (!content) throw new Error("Missing suggestion content");
    expect(canvasElement.querySelector("[data-scroll-area-scrollbar]")).toBeNull();
    expect(getComputedStyle(content).paddingRight).toBe("0px");
  });
}}
  >{@render rows(2)}</Story
>
<Story name="Empty">{@render rows(0)}</Story>
