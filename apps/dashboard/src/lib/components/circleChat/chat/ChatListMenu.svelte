<script lang="ts">
  import type { Snippet } from "svelte";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { useOptionalConversationCorrections } from "$lib/components/circleChat/corrections/corrections.svelte";
  import MessageConversationMenu from "$lib/components/circleChat/corrections/MessageConversationMenu.svelte";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";
  import ChatAnchorMenu from "./ChatAnchorMenu.svelte";
  import ChatMessageMenu from "./ChatMessageMenu.svelte";
  import { useChatInteraction } from "./chatInteraction.svelte";
  import { replyTargetOf } from "./chatRowActions";
  import { provideChatRowMenu } from "./chatRowMenu.svelte";

  interface Props {
    children: Snippet<[Record<string, unknown>]>;
  }

  const { children }: Props = $props();

  const interaction = useChatInteraction();
  const menu = provideChatRowMenu({ editKey: interaction.surface.editKey });
  const corrections = useOptionalConversationCorrections();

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

  {#if menu.open && menu.row}
    {@const row = menu.row}

    {#if row.kind === "anchor"}
      <ChatAnchorMenu {row} onCloseAutoFocus={menu.keepFocus} />
    {:else}
      {@const conversationId = row.conversation?.conversationId ?? null}

      <ChatMessageMenu
        content={row.sourceContent}
        {row}
        onReply={() => interaction.reply(replyTargetOf(row))}
        onCopyLink={() => interaction.surface.copyLink(row)}
        onEdit={() => editDrafts.start(interaction.surface.editKey(row.messageId), row.sourceContent)}
        onDelete={() => menu.confirmDelete(row.messageId)}
        onOpenConversation={conversationId === null
          ? undefined
          : () => interaction.openConversation(conversationId, "message_action")}
        onCloseAutoFocus={menu.keepFocus}
        conversationActions={corrections === undefined ? undefined : conversationActions}
      />

      {#snippet conversationActions()}
        <MessageConversationMenu {row} onclose={menu.close} />
      {/snippet}
    {/if}
  {/if}
</DropdownContextMenu.Root>
