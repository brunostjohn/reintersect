<script lang="ts">
  import type { ComponentProps } from "svelte";
  import PanelLeft from "@lucide/svelte/icons/panel-left";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "#lib/components/ui/button/index.js";
  import { useSidebar } from "#lib/components/ui/sidebar/context.svelte.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    onclick,
    ...restProps
  }: ComponentProps<typeof Button> & {
    onclick?: (e: MouseEvent) => void;
  } = $props();

  const sidebar = useSidebar();
</script>

<Button
  type="button"
  onclick={(e) => {
    onclick?.(e);
    sidebar.toggle();
  }}
  data-sidebar="trigger"
  variant="ghost"
  size="icon"
  class={cn("h-7 w-7", className)}
  {...restProps}
>
  <PanelLeft />
  <span class="sr-only">{m.ui_sidebar_toggle()}</span>
</Button>
