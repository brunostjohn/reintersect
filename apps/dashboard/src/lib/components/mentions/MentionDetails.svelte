<script lang="ts">
  import type { MentionDetailsProps } from "@reintersect/tiptap/svelte";
  import CircleMentionCard from "./cards/CircleMentionCard.svelte";
  import PersonMentionCard from "./cards/PersonMentionCard.svelte";
  import PostMentionCard from "./cards/PostMentionCard.svelte";

  const { id, label, type }: MentionDetailsProps = $props();
</script>

{#if type === "circle"}
  <CircleMentionCard {id} {label} />
{:else if type === "post"}
  <PostMentionCard {id} {label} />
{:else}
  <PersonMentionCard {id} {label} />
{/if}
