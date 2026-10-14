<script lang="ts">
  import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
  import Globe from "@lucide/svelte/icons/globe";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { useConversationPublicLink } from "./useConversationPublicLink.svelte";

  interface Props {
    postId: string;
    teamId: string;
    onShare: (source: PublicLinkSource) => void;
  }

  const { postId, teamId, onShare }: Props = $props();

  const link = useConversationPublicLink(() => ({ postId, teamId }));
</script>

{#if link.shareable && link.source}
  {@const source = link.source}

  <DropdownContextMenu.Item closeOnSelect deferSelectUntilClosed onSelect={() => onShare(source)}>
    <Globe class="mr-2 size-4" />
    <span data-testid="share-conversation-publicly">{m.public_links_menu_share()}</span>
  </DropdownContextMenu.Item>
{/if}
