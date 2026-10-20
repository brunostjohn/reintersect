<script lang="ts">
  import type { BookmarkRow } from "./types";
  import type { CircleBookmarksState } from "./useCircleBookmarks.svelte";
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import FolderInput from "@lucide/svelte/icons/folder-input";
  import FolderPlus from "@lucide/svelte/icons/folder-plus";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Trash from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { copyTextToClipboard, DropdownContextMenu } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import {
    openDeleteFolderDialog,
    openEditBookmarkDialog,
    openNewFolderDialog,
  } from "./bookmarkDialogState.svelte";
  import { childrenCount } from "./bookmarkTree";

  interface Props {
    row: BookmarkRow;
    teamId: string;
    canManage: boolean;
    state: CircleBookmarksState;
    folders: ReadonlyArray<BookmarkRow>;
    onMoveToFolder?: (id: string, folderId: string | null) => void;
  }

  const { row, teamId, canManage, state: bookmarks, folders, onMoveToFolder }: Props = $props();

  const isLink = $derived(row.kind === "link");

  const copyLink = (href: string) => {
    void copyTextToClipboard(href).catch(() => toast.error(m.common_feedback_couldnt_copy_link()));
  };

  const moveToFolder = (folderId: string | null) => {
    if (onMoveToFolder) onMoveToFolder(row.id, folderId);
    else bookmarks.moveToFolder(row.id, folderId);
  };
</script>

{#if row.href !== null}
  {@const href = row.href}
  <DropdownContextMenu.Item onSelect={() => copyLink(href)}>
    <Copy class="mr-2 size-4" />
    <span>{m.common_actions_copy_link()}</span>
  </DropdownContextMenu.Item>
{/if}

{#if canManage}
  <DropdownContextMenu.Item onSelect={() => openEditBookmarkDialog({ teamId, bookmark: row })}>
    <Pencil class="mr-2 size-4" />
    <span>{m.common_actions_edit()}</span>
  </DropdownContextMenu.Item>
  <DropdownContextMenu.Item
    disabled={!bookmarks.canMove(row.id, "up")}
    onSelect={() => bookmarks.move(row.id, "up")}
  >
    <ArrowUp class="mr-2 size-4" />
    <span>{m.circles_bookmarks_move_up()}</span>
  </DropdownContextMenu.Item>
  <DropdownContextMenu.Item
    disabled={!bookmarks.canMove(row.id, "down")}
    onSelect={() => bookmarks.move(row.id, "down")}
  >
    <ArrowDown class="mr-2 size-4" />
    <span>{m.circles_bookmarks_move_down()}</span>
  </DropdownContextMenu.Item>

  {#if isLink}
    <DropdownContextMenu.Sub mobileTitle={m.circles_bookmarks_move_to_folder()}>
      <DropdownContextMenu.SubTrigger>
        <FolderInput class="mr-2 size-4" />
        <span>{m.circles_bookmarks_move_to_folder()}</span>
      </DropdownContextMenu.SubTrigger>
      <DropdownContextMenu.SubContent>
        <DropdownContextMenu.Item
          disabled={row.parentId === null}
          onSelect={() => moveToFolder(null)}
        >
          <span class="min-w-0 flex-1 truncate">{m.circles_bookmarks_no_folder()}</span>
          {#if row.parentId === null}
            <Check class="ml-2 size-4" />
          {/if}
        </DropdownContextMenu.Item>
        {#each folders as folder (folder.id)}
          <DropdownContextMenu.Item
            disabled={row.parentId === folder.id}
            onSelect={() => moveToFolder(folder.id)}
          >
            <span class="min-w-0 flex-1 truncate">{folder.name}</span>
            {#if row.parentId === folder.id}
              <Check class="ml-2 size-4" />
            {/if}
          </DropdownContextMenu.Item>
        {/each}
        <DropdownContextMenu.Separator />
        <DropdownContextMenu.Item
          disabled={bookmarks.atLimit}
          onSelect={() => openNewFolderDialog({ teamId, bookmarkId: row.id })}
        >
          <FolderPlus class="mr-2 size-4" />
          <span>{m.circles_bookmarks_new_folder_option()}</span>
        </DropdownContextMenu.Item>
      </DropdownContextMenu.SubContent>
    </DropdownContextMenu.Sub>
  {/if}

  <DropdownContextMenu.Separator />

  {#if isLink}
    <DropdownContextMenu.Item destructive onSelect={() => bookmarks.remove(row.id)}>
      <Trash class="mr-2 size-4" />
      <span>{m.circles_bookmarks_remove()}</span>
    </DropdownContextMenu.Item>
  {:else}
    <DropdownContextMenu.Item
      destructive
      onSelect={() =>
        openDeleteFolderDialog({
          teamId,
          id: row.id,
          name: row.name,
          count: childrenCount({ rows: bookmarks.rows, folderId: row.id }),
        })}
    >
      <Trash class="mr-2 size-4" />
      <span>{m.circles_bookmarks_delete_folder()}</span>
    </DropdownContextMenu.Item>
  {/if}
{/if}
