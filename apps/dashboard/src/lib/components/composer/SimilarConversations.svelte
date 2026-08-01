<script lang="ts">
  import type { SimilarConversationHit } from "$lib/components/composer/similarConversationsQuery";
  import { Accordion } from "@reintersect/ui";
  import { analytics } from "$lib/analytics";
  import SimilarConversationRow from "$lib/components/composer/SimilarConversationRow.svelte";

  interface Props {
    hits: SimilarConversationHit[];
    refreshFailed: boolean;
    teamId: string | undefined;
    onOpenConversation: (event: MouseEvent) => void;
  }

  const { hits, refreshFailed, teamId, onOpenConversation }: Props = $props();

  const ACCORDION_ITEM = "similar-conversations";

  let accordionValue = $state(ACCORDION_ITEM);
  // svelte-ignore state_referenced_locally
  const hadHitsAtMount = hits.length > 0;
  let hasUserToggled = $state(false);
  const suppressOpenAnimation = $derived(hadHitsAtMount && !hasUserToggled);
  // Non-reactive so recording the impression does not retrigger this effect.
  const reportedShown = { current: false };

  $effect(() => {
    if (reportedShown.current || hits.length === 0) return;

    reportedShown.current = true;
    analytics.capture("similar_conversations_shown", {
      circle_id: teamId,
      result_count: hits.length,
      results: hits.map((hit, rank) => ({
        post_id: hit.id,
        post_circle_id: hit.circle.id,
        rank,
        weighted_ranking_score: hit._federation?.weightedRankingScore,
      })),
    });
  });

  const handleOpen = (event: MouseEvent, hit: SimilarConversationHit, rank: number) => {
    analytics.capture("similar_conversation_opened", {
      circle_id: teamId,
      post_id: hit.id,
      post_circle_id: hit.circle.id,
      rank,
      result_count: hits.length,
      weighted_ranking_score: hit._federation?.weightedRankingScore,
    });
    onOpenConversation(event);
  };
</script>

{#if hits.length > 0}
  <div class="w-full">
    <Accordion.Root type="single" bind:value={accordionValue}>
      <Accordion.Item value={ACCORDION_ITEM} class="border-b-0">
        <Accordion.Trigger
          class="justify-start gap-1.5 py-1.5 pl-2 text-xs font-medium text-muted-foreground hover:no-underline [&>svg]:size-3.5"
          onclick={() => (hasUserToggled = true)}
        >
          {hits.length}
          similar conversation{hits.length === 1 ? "" : "s"}
          {#if refreshFailed}
            <span role="status" class="ml-auto font-normal"> May be outdated </span>
          {/if}
        </Accordion.Trigger>
        <Accordion.Content
          class={suppressOpenAnimation ? "data-[state=open]:animate-none" : undefined}
        >
          <div class="flex flex-col gap-2">
            {#each hits as hit, rank (hit.id)}
              <SimilarConversationRow {hit} onOpen={(event) => handleOpen(event, hit, rank)} />
            {/each}
          </div>
        </Accordion.Content>
      </Accordion.Item>
    </Accordion.Root>
  </div>
{/if}
