<script lang="ts">
  import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
  import type { Snippet } from "svelte";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { untrack } from "svelte";
  import PublicLinkDialog from "$lib/components/publicLinks/PublicLinkDialog.svelte";
  import ConversationRowMenu from "./ConversationRowMenu.svelte";
  import { provideConversationListMenu } from "./conversationMenuState.svelte";

  interface Props {
    teamId: string;
    teamSlug: string;
    children: Snippet<[Record<string, unknown>]>;
  }

  const { teamId, teamSlug, children }: Props = $props();

  const menu = provideConversationListMenu();

  let shareSource = $state<PublicLinkSource | null>(null);
  let shareOpen = $state(false);

  const sharePublicly = (source: PublicLinkSource) => {
    shareSource = source;
    shareOpen = true;
  };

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
  <DropdownContextMenu.Area shouldOpen={menu.shouldOpen}>
    {#snippet child({ props })}
      {@render children({ ...props, tabindex: undefined })}
    {/snippet}
  </DropdownContextMenu.Area>

  {#if menu.open && menu.row}
    {@const row = menu.row}

    <ConversationRowMenu
      card={row.card}
      {teamId}
      {teamSlug}
      hasDecision={row.hasDecision}
      onrename={row.rename}
      onsharepublicly={sharePublicly}
      onclose={menu.close}
    />
  {/if}
</DropdownContextMenu.Root>

{#if shareSource !== null}
  <PublicLinkDialog bind:open={shareOpen} source={shareSource} entry="conversation_row_menu" />
{/if}
