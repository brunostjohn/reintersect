<script lang="ts">
  import type { Snippet } from "svelte";
  import type { SidebarMoveDirection, SidebarSectionKey } from "$lib/preferences/types";
  import type { SidebarSectionDnd } from "./sectionDnd.svelte";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, cn, DropdownContextMenu, mergeProps, Sidebar } from "@reintersect/ui";
  import StaggeredShow from "@reintersect/ui/components/StaggeredShow";
  import { tick } from "svelte";
  import SidebarSectionMenuItems from "./SidebarSectionMenuItems.svelte";

  interface Props {
    sectionKey: SidebarSectionKey;
    label: string;
    loading: boolean;
    loadingLabel: string;
    dnd: SidebarSectionDnd | undefined;
    actions?: Snippet;
  }

  const { sectionKey, label, loading, loadingLabel, dnd, actions }: Props = $props();

  const MOVE_KEYS: Record<string, SidebarMoveDirection> = { ArrowUp: "up", ArrowDown: "down" };

  // i18n-ignore: aria-keyshortcuts takes key names, not copy
  const MOVE_SHORTCUTS = "Alt+ArrowUp Alt+ArrowDown";

  let menuOpen = $state(false);

  const handleKeyDown = (event: KeyboardEvent) => {
    const direction = MOVE_KEYS[event.key];
    const header = event.currentTarget;

    if (dnd === undefined || direction === undefined || !event.altKey) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;

    event.preventDefault();

    const moved = dnd.move(sectionKey, direction, "keyboard");

    if (!(moved && header instanceof HTMLElement)) return;

    void tick().then(() => {
      header.focus({ preventScroll: true });
      header.scrollIntoView({ block: "nearest" });
    });
  };

  const keepMenuPressFromToggling = (event: MouseEvent) => {
    if (!menuOpen) return;

    event.preventDefault();
    event.stopPropagation();
  };
</script>

{#snippet trigger()}
  <Sidebar.GroupLabel>
    {#snippet child({ props })}
      <Collapsible.Trigger
        {...mergeProps(props, {
          class: cn(
            props.class as string | undefined,
            "group/trigger flex w-full min-w-0 items-center justify-start gap-2 font-semibold uppercase transition-colors hover:text-sidebar-foreground",
            dnd?.dragEnabled && "cursor-grab active:cursor-grabbing",
          ),
          onkeydown: handleKeyDown,
        })}
        aria-keyshortcuts={dnd === undefined ? undefined : MOVE_SHORTCUTS}
        data-sidebar-section-header=""
      >
        <span class="truncate">{label}</span>
        <ChevronDown
          class="size-3.5 shrink-0 text-muted-foreground transition-[color,transform] group-hover/trigger:text-sidebar-foreground group-data-[state=closed]/trigger:-rotate-90"
          aria-hidden="true"
        />
        {#if loading}
          <StaggeredShow delay={300}>
            <LoaderCircle
              class="size-3.5 shrink-0 animate-spin text-muted-foreground"
              aria-label={loadingLabel}
            />
          </StaggeredShow>
        {/if}
      </Collapsible.Trigger>
    {/snippet}
  </Sidebar.GroupLabel>
{/snippet}

<div class="flex items-center rounded-md transition-colors hover:bg-sidebar-accent">
  <div class="min-w-0 flex-1">
    {#if dnd === undefined}
      {@render trigger()}
    {:else}
      <DropdownContextMenu.Root bind:contextMenuOpen={menuOpen}>
        <DropdownContextMenu.Area>
          <div
            class="select-none [-webkit-touch-callout:none]"
            onclickcapture={keepMenuPressFromToggling}
            {@attach dnd.handle(() => sectionKey)}
          >
            {@render trigger()}
          </div>
        </DropdownContextMenu.Area>
        <DropdownContextMenu.Content
          mobileAccessibleLabel={m.common_a11y_actions_for({ name: label })}
        >
          <SidebarSectionMenuItems {dnd} {sectionKey} />
        </DropdownContextMenu.Content>
      </DropdownContextMenu.Root>
    {/if}
  </div>
  {#if actions}
    <div class="flex shrink-0 items-center">{@render actions()}</div>
  {/if}
</div>
