<script lang="ts">
  import type { Snippet } from "svelte";
  import SelectionToolbar from "$lib/components/textReactions/SelectionToolbar.svelte";
  import { provideSelectionAnchor } from "$lib/components/textReactions/selectionAnchor.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const selectionAnchor = provideSelectionAnchor();
</script>

{@render children()}

{#if selectionAnchor.current !== null || selectionAnchor.pickerRequested}
  <SelectionToolbar />
{/if}
