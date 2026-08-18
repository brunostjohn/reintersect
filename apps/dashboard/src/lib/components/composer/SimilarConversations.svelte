<script lang="ts">
  import type { SimilarConversationHit } from "$lib/components/composer/similarConversationsQuery";
  import { Accordion } from "@reintersect/ui";
  import { flip } from "svelte/animate";
  import { cubicInOut, cubicOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import { analytics } from "$lib/analytics";
  import SimilarConversationRow from "$lib/components/composer/SimilarConversationRow.svelte";
  import { testIdProps } from "$lib/utils";

  const MOTION_DURATION_MS = 180;

  interface Props {
    hits: SimilarConversationHit[];
    refreshFailed: boolean;
    teamId: string | undefined;
    onOpenConversation: (event: MouseEvent) => void;
  }

  const { hits, refreshFailed, teamId, onOpenConversation }: Props = $props();

  const ACCORDION_ITEM = "similar-conversations";

  let accordionValue = $state(ACCORDION_ITEM);
  let hasUserToggled = $state(false);
  const suppressOpenAnimation = $derived(!hasUserToggled);
  const reportedPostIds = new Set<string>();

  $effect(() => {
    const newlyShown = hits.flatMap((hit, rank) => {
      if (reportedPostIds.has(hit.id)) return [];

      reportedPostIds.add(hit.id);
      return [{ hit, rank }];
    });
    if (newlyShown.length === 0) return;

    analytics.capture("similar_conversations_shown", {
      circle_id: teamId,
      result_count: hits.length,
      results: newlyShown.map(({ hit, rank }) => ({
        post_id: hit.id,
        post_circle_id: hit.circle.id,
        rank,
        ranking_score: hit._rankingScore,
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
      ranking_score: hit._rankingScore,
      result_count: hits.length,
      weighted_ranking_score: hit._federation?.weightedRankingScore,
    });
    onOpenConversation(event);
  };

  const reveal = (node: HTMLElement) => {
    const { height } = node.getBoundingClientRect();

    return {
      duration: prefersReducedMotion.current ? 0 : MOTION_DURATION_MS,
      easing: cubicOut,
      css: (t: number, u: number) =>
        `height: ${t * height}px; opacity: ${t}; overflow: hidden; transform: translate3d(0, ${u * 4}px, 0);`,
    };
  };

  const layoutMove = () => ({
    duration: prefersReducedMotion.current ? 0 : MOTION_DURATION_MS,
    easing: cubicInOut,
  });
</script>

{#if hits.length > 0}
  <div {...testIdProps("similarConversations")} class="w-full" transition:reveal>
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
              <div transition:reveal animate:flip={layoutMove()}>
                <SimilarConversationRow {hit} onOpen={(event) => handleOpen(event, hit, rank)} />
              </div>
            {/each}
          </div>
        </Accordion.Content>
      </Accordion.Item>
    </Accordion.Root>
  </div>
{/if}
