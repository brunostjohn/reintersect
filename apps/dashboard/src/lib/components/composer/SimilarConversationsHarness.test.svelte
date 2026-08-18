<script lang="ts">
  import type { SimilarConversationHit } from "$lib/components/composer/similarConversationsQuery";
  import SimilarConversations from "$lib/components/composer/SimilarConversations.svelte";

  let hits = $state<SimilarConversationHit[]>([]);

  export const show = (nextHits: SimilarConversationHit[]) => {
    hits = nextHits;
  };
</script>

<SimilarConversations
  {hits}
  refreshFailed={false}
  teamId="circle-1"
  onOpenConversation={() => undefined}
/>
