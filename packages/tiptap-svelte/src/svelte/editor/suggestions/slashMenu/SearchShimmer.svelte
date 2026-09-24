<script lang="ts">
  import { syncShimmerPhase } from "@reintersect/ui";

  interface Props {
    label: string;
  }

  const { label }: Props = $props();
</script>

<div class="space-y-1 p-1.5" role="status" {@attach syncShimmerPhase}>
  <span class="sr-only">{label}</span>
  {#each [0, 1, 2] as index (index)}
    <div
      class="flex min-h-12 flex-col justify-center gap-2 rounded-lg px-2 py-2"
      aria-hidden="true"
    >
      <span class="shimmer-block h-3.5 w-5/6 rounded bg-muted"></span>
      <span class="shimmer-block h-3 w-1/2 rounded bg-muted"></span>
    </div>
  {/each}
</div>
