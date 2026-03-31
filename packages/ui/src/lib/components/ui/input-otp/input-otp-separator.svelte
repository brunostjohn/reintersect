<script lang="ts">
  import type { WithElementRef } from "bits-ui";
  import type { HTMLAttributes } from "svelte/elements";
  import Dot from "@lucide/svelte/icons/dot";

  let {
    ref = $bindable(null),
    children,
    ...restProps
  }: WithElementRef<HTMLAttributes<HTMLDivElement>> = $props();
</script>

<!-- biome-ignore lint/a11y/useAriaPropsForRole: didnt write this -->
<div bind:this={ref} role="separator" {...restProps}>
  {#if children}
    {@render children?.()}
  {:else}
    <Dot />
  {/if}
</div>
