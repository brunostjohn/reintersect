<script module lang="ts">
  const PANE_ROW_ATTRIBUTE = "data-circle-pane-message";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { untrack } from "svelte";
  import ChatMessageMenu from "$lib/components/circleChat/chat/ChatMessageMenu.svelte";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { replyTargetOf } from "$lib/components/circleChat/chat/chatRowActions";
  import { provideChatRowMenu } from "$lib/components/circleChat/chat/chatRowMenu.svelte";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";
  import { copyPaneMessageLink } from "./paneMessageCopy";
  import { paneMessageEditKey } from "./paneTimeline";

  interface Props {
    children: Snippet<[Record<string, unknown>]>;
  }

  const { children }: Props = $props();

  const interaction = useChatInteraction();
  const menu = provideChatRowMenu({
    editKey: paneMessageEditKey,
    rowAttribute: PANE_ROW_ATTRIBUTE,
  });

  $effect(() => {
    const { open } = menu;

    untrack(() => menu.follow(open));
  });
</script>

<DropdownContextMenu.Root
  bind:dropdownOpen={menu.dropdownOpen}
  bind:contextMenuOpen={menu.contextMenuOpen}
  exclusive
>
  <DropdownContextMenu.Area
    shouldOpen={(event) => interaction.surface.selection?.active !== true && menu.shouldOpen(event)}
  >
    {#snippet child({ props })}
      {@render children({ ...props, tabindex: undefined })}
    {/snippet}
  </DropdownContextMenu.Area>

  {#if menu.open && menu.row?.kind === "message"}
    {@const row = menu.row}

    <ChatMessageMenu
      content={row.sourceContent}
      {row}
      onReply={() => interaction.reply(replyTargetOf(row))}
      onCopyLink={() =>
        copyPaneMessageLink({ teamSlug: interaction.teamSlug, messageId: row.messageId })}
      onEdit={() => editDrafts.start(paneMessageEditKey(row.messageId), row.sourceContent)}
      onDelete={() => menu.confirmDelete(row.messageId)}
      onShowInChat={() => interaction.jumpToMessage(row.messageId)}
      onCloseAutoFocus={menu.keepFocus}
    />
  {/if}
</DropdownContextMenu.Root>
