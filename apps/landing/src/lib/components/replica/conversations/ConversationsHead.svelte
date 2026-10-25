<script module lang="ts">
  const TAB_CLASS =
    "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] font-medium leading-5";

  const FILTER_CLASS =
    "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-md px-2.5 text-[13px] font-medium text-muted-foreground";
</script>

<script lang="ts">
  import type {
    BoardCardDisplay,
    ConversationsDisplay as Display,
    DisplayMenuDisplay,
  } from "$lib/components/replica/types";
  import type { PersonId } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";
  import ConversationsDisplay from "./ConversationsDisplay.svelte";
  import { CONVERSATIONS_CHROME, CONVERSATIONS_TABS, needsMeLabel } from "./conversations";

  interface Props {
    cards: readonly BoardCardDisplay[];
    compact: boolean;
    viewer: PersonId;
    display: Display;
    menu: DisplayMenuDisplay | null;
  }

  const { cards, compact, viewer, display, menu }: Props = $props();

  const needsMe = $derived(needsMeLabel(cards, viewer));
  const controlHeight = $derived(compact ? "h-9" : "h-8");
</script>

{#snippet filterMenu(label: string, gap: string)}
  <span class={[FILTER_CLASS, "h-8", gap]}>
    <span class="max-w-[9rem] truncate">{label}</span>
    <Icon id="chevron-down" size={16} class="shrink-0 text-muted-foreground" />
  </span>
{/snippet}

<div class="shrink-0 border-b border-border/60 px-3 py-2" data-conversations-head="">
  <div class={["flex items-center gap-x-3 gap-y-2", compact ? "flex-wrap" : "flex-nowrap"]}>
    <div
      class={[
        "flex min-w-0 shrink-0 items-center gap-0.5 overflow-hidden",
        compact && "-mx-3 max-w-[calc(100%+1.5rem)] px-3",
      ]}
      data-conversations-tabs=""
    >
      {#each CONVERSATIONS_TABS as tab (tab.id)}
        <span
          class={[
            TAB_CLASS,
            controlHeight,
            tab.id === "all" ? "bg-muted text-foreground" : "text-muted-foreground",
          ]}
        >
          <span>{tab.label}</span>
          {#if tab.id === "needsMe" && needsMe}
            <span class="tabular-nums text-muted-foreground">{needsMe}</span>
          {/if}
        </span>
      {/each}
    </div>

    <div class={["flex min-w-0 flex-1 items-center gap-1", compact ? "basis-full" : "basis-0"]}>
      <div
        class="flex min-w-0 flex-1 items-center justify-end gap-1.5"
        data-conversations-filters={compact ? "drawer" : "menus"}
      >
        {#if !compact}
          {@render filterMenu(CONVERSATIONS_CHROME.status, "gap-1")}
          {@render filterMenu(CONVERSATIONS_CHROME.person, "gap-1.5")}
        {/if}

        <span
          class={[
            "flex min-w-28 flex-1 items-center gap-1.5 rounded-md border border-border/70 bg-transparent px-3",
            controlHeight,
            compact ? "max-w-none" : "max-w-56",
          ]}
        >
          <Icon id="search" size={14} class="shrink-0 text-muted-foreground" />
          <span
            class={[
              "min-w-0 flex-1 truncate text-muted-foreground",
              compact ? "text-base leading-6" : "text-[13px] leading-5",
            ]}
          >
            {CONVERSATIONS_CHROME.search}
          </span>
        </span>

        {#if compact}
          <span class={[FILTER_CLASS, "h-9 gap-1.5"]}>
            <span class="flex size-4 items-center justify-center">
              <Icon id="list-filter" size={16} class="shrink-0" />
            </span>
            {CONVERSATIONS_CHROME.filters}
          </span>
        {/if}
      </div>

      <ConversationsDisplay {display} {menu} />
    </div>
  </div>
</div>
