<script lang="ts">
  import { prefersReducedMotion } from "svelte/motion";
  import { Drawer as DrawerPrimitive } from "vaul-svelte";

  let {
    shouldScaleBackground = true,
    noBodyStyles = true,
    repositionInputs = false,
    open = $bindable(false),
    activeSnapPoint = $bindable(null),
    ...restProps
  }: DrawerPrimitive.RootProps = $props();

  const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable="true"]';
  const displaced: { editor: HTMLElement | null } = { editor: null };

  $effect(() => {
    if (open) {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement)) return;
      if (!active.matches(EDITABLE_SELECTOR) || active.closest("[data-vaul-drawer]")) return;

      active.blur();
      displaced.editor = active;
      return;
    }

    const { editor } = displaced;
    displaced.editor = null;
    if (editor === null || !editor.isConnected) return;

    editor.focus({ preventScroll: true });
  });
</script>

<DrawerPrimitive.Root
  shouldScaleBackground={shouldScaleBackground && !prefersReducedMotion.current}
  {noBodyStyles}
  {repositionInputs}
  bind:open
  bind:activeSnapPoint
  {...restProps}
/>
