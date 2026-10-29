<script lang="ts">
  import type { PublicLinkOgCard } from "./publicLinkTypes";
  import PublicLinkOgChat from "./PublicLinkOgChat.svelte";
  import PublicLinkOgConversation from "./PublicLinkOgConversation.svelte";
  import PublicLinkOgDecision from "./PublicLinkOgDecision.svelte";
  import PublicLinkOgMessage from "./PublicLinkOgMessage.svelte";
  import PublicLinkOgOutcome from "./PublicLinkOgOutcome.svelte";
  import PublicLinkOgPassport from "./PublicLinkOgPassport.svelte";
  import PublicLinkOgPost from "./PublicLinkOgPost.svelte";
  import PublicLinkOgStory from "./PublicLinkOgStory.svelte";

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
{:else if card.kind === "chatMessage"}
  <PublicLinkOgMessage {card} />
{:else if card.kind === "chatConversation"}
  <PublicLinkOgConversation {card} />
{:else if card.kind === "chatOutcome"}
  <PublicLinkOgOutcome {card} />
{:else if card.kind === "story"}
  <PublicLinkOgStory {card} />
{:else}
  <PublicLinkOgChat {card} />
{/if}
