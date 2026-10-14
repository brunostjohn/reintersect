<script lang="ts">
  import type { MessageLinkRow } from "./chatSources";
  import Globe from "@lucide/svelte/icons/globe";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { messagePublicLinkSource } from "./chatSources";
  import { useCirclePublicLinks } from "./circlePublicLinks.svelte";

  interface Props {
    row: MessageLinkRow;
  }

  const { row }: Props = $props();

  const links = useCirclePublicLinks();
</script>

{#if links?.shareable && links.teamId !== undefined}
  {@const teamId = links.teamId}

  <DropdownContextMenu.Item
    closeOnSelect
    deferSelectUntilClosed
    onSelect={() =>
      links.share({ source: messagePublicLinkSource(row, teamId), entry: "message_menu" })}
  >
    <Globe class="mr-2 size-4" />
    <span data-testid="share-message-publicly">{m.public_links_menu_share()}</span>
  </DropdownContextMenu.Item>
{/if}
