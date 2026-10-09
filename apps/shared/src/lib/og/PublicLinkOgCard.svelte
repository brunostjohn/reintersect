<script lang="ts">
  import type { PublicLinkOgCard } from "./publicLinkTypes";
  import PublicLinkOgChat from "./PublicLinkOgChat.svelte";
  import PublicLinkOgDecision from "./PublicLinkOgDecision.svelte";
  import PublicLinkOgPassport from "./PublicLinkOgPassport.svelte";
  import PublicLinkOgPost from "./PublicLinkOgPost.svelte";

  interface Props {
    card: PublicLinkOgCard;
  }

  const { card }: Props = $props();
</script>

{#if card.kind === "post"}
  <PublicLinkOgPost {card} />
{:else if card.kind === "decision"}
  <PublicLinkOgDecision {card} />
{:else if card.kind === "passport"}
  <PublicLinkOgPassport {card} />
{:else}
  <PublicLinkOgChat {card} />
{/if}
