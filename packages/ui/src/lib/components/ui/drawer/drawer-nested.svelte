<script lang="ts">
  import { prefersReducedMotion } from "svelte/motion";
  import { Drawer as DrawerPrimitive } from "vaul-svelte";

  let {
    shouldScaleBackground = true,
    open = $bindable(false),
    activeSnapPoint = $bindable(null),
    ...restProps
  }: DrawerPrimitive.RootProps = $props();
</script>

<DrawerPrimitive.NestedRoot
  shouldScaleBackground={shouldScaleBackground && !prefersReducedMotion.current}
  bind:open
  bind:activeSnapPoint
  {...restProps}
/>
