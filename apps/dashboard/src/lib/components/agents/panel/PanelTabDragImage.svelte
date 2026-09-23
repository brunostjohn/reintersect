<script lang="ts">
  import type { PanelTabRow } from "./types.ts";
  import { PANEL_TAB_KINDS } from "./tabKinds.ts";

  interface Props {
    tab: PanelTabRow;
    width?: number;
  }

  const { tab, width }: Props = $props();

  const Icon = $derived(PANEL_TAB_KINDS[tab.kind].icon);
</script>

<div
  class="flex h-8 min-w-[120px] max-w-[200px] select-none items-center gap-1.5 rounded-md bg-background pl-2.5 pr-7 text-[13px] text-foreground shadow-md"
  style:width={width === undefined ? undefined : `${width}px`}
>
  <Icon class="size-3.5 shrink-0" aria-hidden="true" />
  <span class="min-w-0 truncate">{tab.title}</span>
</div>
