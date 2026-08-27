<script lang="ts">
  import type { useConversationReadState } from "$lib/components/agents/useConversationReadState.svelte";
  import Check from "@lucide/svelte/icons/check";
  import CircleDot from "@lucide/svelte/icons/circle-dot";
  import Copy from "@lucide/svelte/icons/copy";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Share2 from "@lucide/svelte/icons/share-2";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { DropdownContextMenu } from "@reintersect/ui";

  interface Props {
    canRename: boolean;
    isOwner?: boolean;
    readState: ReturnType<typeof useConversationReadState>;
    onRename: () => void;
    onDelete: () => void;
    onShare?: () => void;
    onCopy: () => void;
  }

  const {
    canRename,
    isOwner = true,
    readState,
    onRename,
    onDelete,
    onShare,
    onCopy,
  }: Props = $props();
</script>

{#if onShare}
  <DropdownContextMenu.Item onSelect={onShare}>
    <Share2 class="mr-2 size-4" />
    <span>Share</span>
  </DropdownContextMenu.Item>
{/if}

<DropdownContextMenu.Item onSelect={onCopy}>
  <Copy class="mr-2 size-4" />
  <span>Make a copy</span>
</DropdownContextMenu.Item>

{#if isOwner}
  <DropdownContextMenu.Item disabled={!canRename} onSelect={onRename}>
    <Pencil class="mr-2 size-4" />
    <span>Rename</span>
  </DropdownContextMenu.Item>
{/if}

<DropdownContextMenu.Item disabled={!readState.canToggle} onSelect={readState.toggle}>
  {#if readState.isRead}
    <CircleDot class="mr-2 size-4" />
    <span>Mark as unread</span>
  {:else}
    <Check class="mr-2 size-4" />
    <span>Mark as read</span>
  {/if}
</DropdownContextMenu.Item>

{#if isOwner}
  <DropdownContextMenu.Separator />

  <DropdownContextMenu.Item destructive onSelect={onDelete}>
    <Trash2 class="mr-2 size-4" />
    <span>Delete</span>
  </DropdownContextMenu.Item>
{/if}
