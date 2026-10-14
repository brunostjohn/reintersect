<script lang="ts">
  import type { PublicLinkEntry } from "@reintersect/effect/publicLinks";
  import PublicLinkChip from "./PublicLinkChip.svelte";
  import PublicLinkDialog from "./PublicLinkDialog.svelte";
  import { useConversationPublicLink } from "./useConversationPublicLink.svelte";

  interface Props {
    postId: string;
    teamId: string;
  }

  const { postId, teamId }: Props = $props();

  const link = useConversationPublicLink(() => ({ postId, teamId }));

  let dialogOpen = $state(false);
  let entry = $state<PublicLinkEntry>("conversation_menu");

  export const open = (from: PublicLinkEntry = "conversation_menu") => {
    entry = from;
    dialogOpen = true;
  };
</script>

{#if link.shared}
  <PublicLinkChip
    kind={link.chipKind}
    size="row"
    onOpen={link.shareable ? () => open("conversation_chip") : undefined}
  />
{/if}

{#if dialogOpen && link.source}
  <PublicLinkDialog bind:open={dialogOpen} source={link.source} {entry} />
{/if}
