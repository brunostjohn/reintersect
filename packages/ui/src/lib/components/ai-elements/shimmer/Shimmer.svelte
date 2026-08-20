<script lang="ts">
  import type { ShimmerProps } from "#lib/components/ai-elements/shimmer/types.js";
  import { syncShimmerPhase } from "#lib/attachments.js";

  const { children, as = "p", class: className, active = true, ...rest }: ShimmerProps = $props();
</script>

<svelte:element
  this={as}
  class={className}
  class:shimmer={active}
  {...rest}
  {@attach active ? syncShimmerPhase : undefined}
>
  {@render children()}
</svelte:element>
