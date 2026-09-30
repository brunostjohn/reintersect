<script lang="ts">
  import { cn } from "@reintersect/ui/utils";
  import RecapRowSkeleton from "./RecapRowSkeleton.svelte";

  interface Props {
    label: string;
    rows?: number;
    class?: string;
  }

  const { label, rows = 6, class: className }: Props = $props();

  const indexes = $derived(Array.from({ length: rows }, (_, index) => index));
</script>

<div class={cn("flex flex-col", className)} role="status" aria-busy="true">
  <span class="sr-only">{label}</span>
  {#each indexes as index (index)}
    <RecapRowSkeleton />
  {/each}
</div>
