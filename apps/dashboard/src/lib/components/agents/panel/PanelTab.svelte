<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ConversationPanelState } from "./panelState.svelte";
  import type { PanelTabDnd } from "./panelTabDnd.svelte";
  import type { PanelTabRow } from "./types.ts";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { cn, DropdownContextMenu, mergeProps } from "@reintersect/ui";
  import { PANEL_TAB_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
  import { useInlineEdit } from "$lib/components/agents/hooks";
  import PanelTabMenuItems from "./PanelTabMenuItems.svelte";
  import { PANEL_TAB_KINDS } from "./tabKinds.ts";
  import { panelIdFor, tabIdFor } from "./types.ts";

  interface Props {
    panel: ConversationPanelState;
    dnd: PanelTabDnd;
    tab: PanelTabRow;
    track: (id: () => string) => Attachment<HTMLElement>;
  }

  const { panel, dnd, tab, track }: Props = $props();

  const rename = useInlineEdit({
    value: () => tab.title,
    onCommit: (title) => panel.renameTab(tab.id, title),
  });

  const Icon = $derived(PANEL_TAB_KINDS[tab.kind].icon);
  const active = $derived(panel.activeTabId === tab.id);
  const placeholder = $derived(dnd.placeholderId === tab.id);
  const busy = $derived(!placeholder && panel.isTabBusy(tab.id));

  const select = () => {
    panel.activate(tab.id);
    panel.requestFocus();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget || event.key !== "F2") return;

    event.preventDefault();
    rename.start();
  };

  const handleMouseDown = (event: MouseEvent) => {
    if (event.button === 1) event.preventDefault();
  };

  const handleAuxClick = (event: MouseEvent) => {
    if (event.button !== 1) return;

    event.preventDefault();
    panel.closeTab(tab.id);
  };

  const close = (event: MouseEvent) => {
    event.stopPropagation();
    panel.closeTab(tab.id);
  };
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    {#snippet child({ props })}
      <div
        {...mergeProps(props, {
          onclick: select,
          ondblclick: rename.start,
          onkeydown: handleKeyDown,
          onmousedown: handleMouseDown,
          onauxclick: handleAuxClick,
        })}
        role="tab"
        id={tabIdFor(tab.id)}
        aria-selected={active}
        aria-controls={panelIdFor(tab.id)}
        tabindex={active ? 0 : -1}
        data-tab-id={tab.id}
        data-drag-placeholder={placeholder ? "" : undefined}
        class={cn(
          "group relative flex h-8 min-w-[120px] max-w-[200px] shrink-0 cursor-default select-none items-center gap-1.5 rounded-md pl-2.5 pr-7 text-[13px] text-muted-foreground outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring aria-selected:bg-muted/50 aria-selected:text-foreground",
          placeholder &&
            "bg-muted/40 ring-1 ring-inset ring-border/70 hover:bg-muted/40 aria-selected:bg-muted/40 [&>*]:invisible",
        )}
        {@attach track(() => tab.id)}
        {@attach rename.isEditing ? undefined : dnd.tab(() => tab)}
      >
        {#if busy}
          <LoaderCircle
            class="size-3.5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none"
            aria-hidden="true"
          />
        {:else}
          <Icon class="size-3.5 shrink-0" aria-hidden="true" />
        {/if}
        {#if rename.isEditing}
          <input
            type="text"
            aria-label={m.agents_panel_tab_title_label()}
            maxlength={PANEL_TAB_TITLE_MAX_LENGTH}
            size={Math.max(2, rename.draft.length)}
            class="min-w-[2ch] max-w-[200px] border-0 bg-transparent p-0 text-base leading-[inherit] text-foreground caret-foreground shadow-none outline-none ring-0 [field-sizing:content] focus:outline-none focus-visible:ring-0 md:text-[13px]"
            onblur={rename.commit}
            onkeydown={rename.handleKeyDown}
            onclick={(event) => event.stopPropagation()}
            bind:value={rename.draft}
            {@attach rename.selectOnMount}
          >
        {:else}
          <span class="min-w-0 truncate" title={tab.title}>{tab.title}</span>
        {/if}
        <button
          type="button"
          tabindex={-1}
          aria-label={m.agents_panel_close_tab({ title: tab.title })}
          class={cn(
            "absolute right-1 grid size-5 place-items-center rounded text-muted-foreground opacity-0 transition-colors hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100",
            active && "opacity-100",
          )}
          onclick={close}
        >
          <X class="size-3" />
        </button>
      </div>
    {/snippet}
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.agents_panel_tab_actions()}
    onCloseAutoFocus={rename.handleMenuCloseAutoFocus}
  >
    <PanelTabMenuItems {panel} {tab} onRename={rename.request} />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
