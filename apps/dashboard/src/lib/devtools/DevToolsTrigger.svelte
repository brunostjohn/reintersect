<script lang="ts">
  import { cn } from "@reintersect/ui/utils";
  import LogoOnly from "$lib/components/LogoOnly.svelte";
  import { devToolsStore } from "$lib/devtools/devToolsStore.svelte";
  import { useDevToolsPosition } from "$lib/devtools/useDevToolsPosition.svelte";

  const position = useDevToolsPosition();
  const attachPosition = position.attach;
</script>

<button
  use:attachPosition
  type="button"
  class={cn(
    "fixed z-50 hidden touch-none items-center rounded-full bg-brand-600 p-4 text-white shadow-lg transition-colors hover:bg-brand-700 lg:flex",
    position.dragging ? "cursor-grabbing" : "cursor-grab",
  )}
  style={position.style}
  aria-label="Open dev tools"
  onpointerdown={position.handlePointerDown}
  onpointermove={position.handlePointerMove}
  onpointerup={position.handlePointerUp}
  onpointercancel={position.handlePointerUp}
  onclick={() => position.handleClick(() => (devToolsStore.open = true))}
  oncontextmenu={(event) => position.handleContextMenu(event, () => (devToolsStore.open = false))}
>
  <LogoOnly class="size-6" />
</button>
