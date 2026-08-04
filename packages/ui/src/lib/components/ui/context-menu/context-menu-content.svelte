<script lang="ts">
  import { ContextMenu as ContextMenuPrimitive } from "bits-ui";
  import { COMPACT_MENU_CONTENT_CLASS } from "#lib/components/ui/menuAppearance.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    portalProps,
    class: className,
    ...restProps
  }: ContextMenuPrimitive.ContentProps & {
    portalProps?: ContextMenuPrimitive.PortalProps;
  } = $props();
</script>

<ContextMenuPrimitive.Portal {...portalProps}>
  <ContextMenuPrimitive.Content
    bind:ref
    class={cn(
      COMPACT_MENU_CONTENT_CLASS,
      className
    )}
    {...restProps}
  />
</ContextMenuPrimitive.Portal>
