<script lang="ts">
  import type { useConversationReadState } from "$lib/components/agents/useConversationReadState.svelte";
  import Check from "@lucide/svelte/icons/check";
  import CircleDot from "@lucide/svelte/icons/circle-dot";
  import Copy from "@lucide/svelte/icons/copy";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { DropdownContextMenu } from "@reintersect/ui";

  interface Props {
    canRename: boolean;
    readState: ReturnType<typeof useConversationReadState>;
    onRename: () => void;
    onDelete: () => void;
    onCopy: () => void;
  }

  const { canRename, readState, onRename, onDelete, onCopy }: Props = $props();
</script>

<DropdownContextMenu.Item onSelect={onCopy}>
  <Copy class="mr-2 size-4" />
  <span>Make a copy</span>
</DropdownContextMenu.Item>

<DropdownContextMenu.Item disabled={!canRename} onSelect={onRename}>
  <Pencil class="mr-2 size-4" />
  <span>Rename</span>
</DropdownContextMenu.Item>

<DropdownContextMenu.Item disabled={!readState.canToggle} onSelect={readState.toggle}>
  {#if readState.isRead}
    <CircleDot class="mr-2 size-4" />
    <span>Mark as unread</span>
  {:else}
    <Check class="mr-2 size-4" />
    <span>Mark as read</span>
  {/if}
</DropdownContextMenu.Item>

<DropdownContextMenu.Separator />

<DropdownContextMenu.Item destructive onSelect={onDelete}>
  <Trash2 class="mr-2 size-4" />
  <span>Delete</span>
</DropdownContextMenu.Item>
