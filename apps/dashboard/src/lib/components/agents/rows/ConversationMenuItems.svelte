<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type {
    useConversationArchive,
    useConversationMuteState,
    useConversationReadState,
  } from "$lib/components/agents/hooks";
  import Archive from "@lucide/svelte/icons/archive";
  import ArchiveRestore from "@lucide/svelte/icons/archive-restore";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Check from "@lucide/svelte/icons/check";
  import CircleDot from "@lucide/svelte/icons/circle-dot";
  import Copy from "@lucide/svelte/icons/copy";
  import Link from "@lucide/svelte/icons/link";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Share2 from "@lucide/svelte/icons/share-2";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
  import { copyTextToClipboard, DropdownContextMenu } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import { resolve } from "$app/paths";
  import { ConversationPinMenuItems } from "$lib/components/agents/pins";
  import { FavouriteMenuItems } from "$lib/components/favourites";

  interface Props {
    conversationId: string;
    conversationType: ConversationType;
    canRename: boolean;
    isOwner?: boolean;
    readState: ReturnType<typeof useConversationReadState>;
    muteState: ReturnType<typeof useConversationMuteState>;
    archiveState: ReturnType<typeof useConversationArchive>;
    onRename: () => void;
    onDelete: () => void;
    onShare?: () => void;
    onCopy: () => void;
    movablePin?: boolean;
  }

  const {
    conversationId,
    conversationType,
    canRename,
    isOwner = true,
    readState,
    muteState,
    archiveState,
    onRename,
    onDelete,
    onShare,
    onCopy,
    movablePin = false,
  }: Props = $props();

  const copyLink = async () => {
    try {
      await copyTextToClipboard(`${window.location.origin}${resolve(`/agents/${conversationId}`)}`);
    } catch {
      toast.error(m.common_feedback_couldnt_copy_link());
    }
  };
</script>

<FavouriteMenuItems target={{ _tag: "conversation", conversationId }} />
<ConversationPinMenuItems
  {conversationId}
  archived={archiveState.isArchived}
  movable={movablePin}
/>

{#if onShare}
  <DropdownContextMenu.Item onSelect={onShare}>
    <Share2 class="mr-2 size-4" />
    <span>{m.common_actions_share()}</span>
  </DropdownContextMenu.Item>
{/if}

<DropdownContextMenu.Item onSelect={copyLink}>
  <Link class="mr-2 size-4" />
  <span>{m.common_actions_copy_link()}</span>
</DropdownContextMenu.Item>

{#if AGENT_CAPABILITIES[conversationType].copy}
  <DropdownContextMenu.Item onSelect={onCopy}>
    <Copy class="mr-2 size-4" />
    <span>{m.agents_menu_make_a_copy()}</span>
  </DropdownContextMenu.Item>
{/if}

{#if isOwner}
  <DropdownContextMenu.Item disabled={!canRename} deferSelectUntilClosed onSelect={onRename}>
    <Pencil class="mr-2 size-4" />
    <span>{m.common_actions_rename()}</span>
  </DropdownContextMenu.Item>
{/if}

<DropdownContextMenu.Item disabled={!readState.canToggle} onSelect={readState.toggle}>
  {#if readState.isRead}
    <CircleDot class="mr-2 size-4" />
    <span>{m.common_actions_mark_as_unread()}</span>
  {:else}
    <Check class="mr-2 size-4" />
    <span>{m.common_actions_mark_as_read()}</span>
  {/if}
</DropdownContextMenu.Item>

<DropdownContextMenu.Item onSelect={muteState.toggle}>
  {#if muteState.isMuted}
    <Bell class="mr-2 size-4" />
    <span>{m.common_actions_unmute_notifications()}</span>
  {:else}
    <BellOff class="mr-2 size-4" />
    <span>{m.common_actions_mute_notifications()}</span>
  {/if}
</DropdownContextMenu.Item>

{#if isOwner}
  <DropdownContextMenu.Separator />

  {#if archiveState.isArchived}
    <DropdownContextMenu.Item onSelect={archiveState.unarchive}>
      <ArchiveRestore class="mr-2 size-4" />
      <span>{m.common_actions_unarchive()}</span>
    </DropdownContextMenu.Item>

    <DropdownContextMenu.Item destructive onSelect={onDelete}>
      <Trash2 class="mr-2 size-4" />
      <span>{m.common_actions_delete()}</span>
    </DropdownContextMenu.Item>
  {:else}
    <DropdownContextMenu.Item onSelect={archiveState.archive}>
      <Archive class="mr-2 size-4" />
      <span>{m.common_actions_archive()}</span>
    </DropdownContextMenu.Item>
  {/if}
{/if}
