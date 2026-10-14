<script lang="ts">
  import { useCirclePublicLinks } from "./circlePublicLinks.svelte";
  import PublicLinkChip from "./PublicLinkChip.svelte";

  interface Props {
    postId: string;
    class?: string;
  }

  const { postId, class: className }: Props = $props();

  const links = useCirclePublicLinks();

  const link = $derived(links?.forConversation(postId));
  const kind = $derived(
    link?.kind === "chatConversation" && link.shape === "outcome" ? "outcome" : "post",
  );
</script>

{#if link}
  <span
    class={["inline-flex shrink-0 items-center", className]}
    data-testid="conversation-public-link"
  >
    <PublicLinkChip {kind} size="inline" />
  </span>
{/if}
