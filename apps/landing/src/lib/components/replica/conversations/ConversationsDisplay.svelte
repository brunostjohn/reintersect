<script module lang="ts">
  const MENU_FROM_SCALE = 0.95;

  const MENU_FROM_Y_PX = -8;
</script>

<script lang="ts">
  import type { ConversationsDisplay, DisplayMenuDisplay } from "$lib/components/replica/types";
  import Icon from "$lib/components/Icon.svelte";
  import { clamp01, lerp } from "$lib/components/replica/base/motion";
  import { TARGETS } from "$lib/components/replica/targets";
  import { DISPLAY_ICONS, DISPLAY_OPTIONS } from "./conversations";

  interface Props {
    display: ConversationsDisplay;
    menu: DisplayMenuDisplay | null;
  }

  const { display, menu }: Props = $props();

  const open = $derived(clamp01(menu?.progress ?? 0));
  const hovered = $derived(menu !== null && menu.highlighted === null);
</script>

<span class="relative flex shrink-0">
  <span
    class={[
      "inline-flex h-8 shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-md px-2 text-sm font-medium",
      hovered ? "bg-accent text-accent-foreground" : "text-muted-foreground",
    ]}
    data-conversations-display=""
    data-demo={TARGETS.conversationsDisplay}
  >
    <Icon id={DISPLAY_ICONS[display]} size={16} class="shrink-0" />
    <Icon id="chevron-down" size={16} class="shrink-0" />
  </span>

  {#if menu && open > 0}
    <div
      class="absolute right-0 top-full z-50 mt-1.5 w-max min-w-[8rem] rounded-xl border border-card-foreground/15 bg-primary-foreground p-1 text-primary shadow-lg"
      style:opacity={open}
      style:transform="translateY({lerp([MENU_FROM_Y_PX, 0], open)}px) scale({lerp([MENU_FROM_SCALE, 1], open)})"
      data-conversations-display-menu=""
    >
      {#each DISPLAY_OPTIONS as item (item.option)}
        <div
          class={[
            "relative flex select-none items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-normal leading-5 text-primary",
            menu.highlighted === item.option && "bg-muted/50",
          ]}
          data-demo={TARGETS.displayOption(item.option)}
        >
          <Icon id={item.icon} size={14} class="shrink-0" />
          <span class="flex-1">{item.label}</span>
          <Icon
            id="check"
            size={14}
            class={["shrink-0", item.option !== display && "text-transparent"]}
          />
        </div>
      {/each}
    </div>
  {/if}
</span>
