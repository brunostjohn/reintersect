<script lang="ts">
  import type { HTMLLiAttributes } from "svelte/elements";
  import type { BookmarkRow } from "./types";
  import type { CircleBookmarksState } from "./useCircleBookmarks.svelte";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import BookmarkIcon from "./BookmarkIcon.svelte";
  import BookmarkRowMenuItems from "./BookmarkRowMenuItems.svelte";
  import {
    BOOKMARK_ROW_ACTION_CLASS,
    BOOKMARK_ROW_CLASS,
    BOOKMARK_ROW_CONTROL_CLASS,
    BOOKMARK_ROW_SURFACE_CLASS,
  } from "./bookmarkRowStyles";

  interface Props extends HTMLLiAttributes {
    row: BookmarkRow;
    teamId: string;
    canManage: boolean;
    state: CircleBookmarksState;
    expanded: boolean;
    nestTarget: boolean;
    childCount: number;
    actionsVisible?: boolean;
    onToggle: () => void;
  }

  const {
    row,
    teamId,
    canManage,
    state: bookmarks,
    expanded,
    nestTarget,
    childCount,
    actionsVisible = false,
    onToggle,
    class: className,
    ...rest
  }: Props = $props();

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);

  const menuOpen = $derived(dropdownOpen || contextMenuOpen);
  const nestAttribute = $derived(nestTarget ? "" : undefined);
</script>

{#snippet folderButton()}
  <button
    type="button"
    class={BOOKMARK_ROW_CONTROL_CLASS}
    aria-expanded={expanded}
    aria-label={m.circles_bookmarks_folder_toggle_label({ name: row.name, count: childCount })}
    onclick={onToggle}
  >
    <BookmarkIcon emoji={row.emoji} kind="folder" {expanded} />
    <span class="min-w-0 truncate">{row.name}</span>
    <ChevronRight
      class={cn(
        "size-3.5 shrink-0 text-muted-foreground transition-transform",
        expanded && "rotate-90",
      )}
      aria-hidden="true"
    />
  </button>
{/snippet}

{#if canManage}
  <DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen>
    <DropdownContextMenu.Area>
      {#snippet child({ props })}
        <li {...props} {...rest} class={cn(BOOKMARK_ROW_CLASS, className)} data-bookmark-row="">
          <div class={BOOKMARK_ROW_SURFACE_CLASS} data-nest-target={nestAttribute}>
            {@render folderButton()}
            <DropdownContextMenu.Button>
              {#snippet child({ props: dropdownProps })}
                <Button
                  {...dropdownProps}
                  variant="ghost"
                  class={cn(BOOKMARK_ROW_ACTION_CLASS, (menuOpen || actionsVisible) && "opacity-100")}
                  aria-label={m.common_a11y_actions_for({ name: row.name })}
                >
                  <Ellipsis />
                </Button>
              {/snippet}
            </DropdownContextMenu.Button>
          </div>
        </li>
      {/snippet}
    </DropdownContextMenu.Area>
    <DropdownContextMenu.Content
      mobileAccessibleLabel={m.circles_bookmarks_folder_actions_label()}
      onCloseAutoFocus={(event) => event.preventDefault()}
    >
      <BookmarkRowMenuItems {row} {teamId} {canManage} state={bookmarks} folders={[]} />
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
{:else}
  <li {...rest} class={cn(BOOKMARK_ROW_CLASS, className)} data-bookmark-row="">
    <div class={BOOKMARK_ROW_SURFACE_CLASS} data-nest-target={nestAttribute}>
      {@render folderButton()}
    </div>
  </li>
{/if}
