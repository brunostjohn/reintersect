<script lang="ts">
  import type { ShimmerProps } from "#lib/components/ai-elements/shimmer/types.js";
  import { startShimmerSweep, syncShimmerPhase } from "#lib/attachments.js";

  const {
    children,
    as = "p",
    class: className,
    active = true,
    phase = "global",
    ...rest
  }: ShimmerProps = $props();

  const attachment = $derived(phase === "mount" ? startShimmerSweep : syncShimmerPhase);
</script>

<svelte:element
  this={as}
  class={className}
  class:shimmer={active}
  {...rest}
  {@attach active ? attachment : undefined}
>
  {@render children()}
</svelte:element>
