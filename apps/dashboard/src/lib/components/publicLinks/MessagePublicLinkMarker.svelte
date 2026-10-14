<script lang="ts">
  import type { MessageLinkRow } from "./chatSources";
  import { messagePublicLinkSource } from "./chatSources";
  import { useCirclePublicLinks } from "./circlePublicLinks.svelte";
  import PublicLinkChip from "./PublicLinkChip.svelte";

  interface Props {
    row: MessageLinkRow;
    class?: string;
  }

  const { row, class: className }: Props = $props();

  const links = useCirclePublicLinks();

  const shared = $derived(links?.forMessage(row.messageId) !== undefined);
</script>

{#if links && shared}
  {@const teamId = links.teamId}

  <span class={["inline-flex shrink-0", className]} data-testid="message-public-link">
    <PublicLinkChip
      kind="message"
      size="inline"
      onOpen={links.shareable && teamId !== undefined
        ? () => links.share({ source: messagePublicLinkSource(row, teamId), entry: "message_chip" })
        : undefined}
    />
  </span>
{/if}
