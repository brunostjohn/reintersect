<script lang="ts">
  import ChainStep from "./ChainStep.svelte";

  interface Props {
    expandable?: boolean;
    isLast?: boolean;
    open?: boolean;
    lines?: number;
  }

  let { expandable = true, isLast = false, open = $bindable(false), lines = 2 }: Props = $props();

  const lineNumbers = $derived(Array.from({ length: lines }, (_, line) => line));

  const handleOpenChange = (next: boolean) => {
    open = next;
  };
</script>

<ChainStep {isLast} {expandable} {open} onOpenChange={handleOpenChange}>
  <span data-activity-icon></span>
  <span>Edited anchor.ts</span>

  {#snippet detail()}
    {#each lineNumbers as line (line)}
      <p data-detail-line>Line {line}</p>
    {/each}
  {/snippet}
</ChainStep>
