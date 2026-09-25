<script lang="ts">
  import type { SearchAnswerCitation } from "@reintersect/backend/schema";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { provideDecisionBlockContext } from "$lib/components/teams/postView/decisionBlockContext.svelte";
  import PublishedDecision from "$lib/components/teams/postView/PublishedDecision.svelte";
  import { asPublishedDecisionRecord } from "$lib/components/teams/postView/types";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    citation: Extract<SearchAnswerCitation, { kind: "decision" }>;
    onopen: () => void;
  }

  const { citation, onopen }: Props = $props();

  const postQuery = useZeroQuery(() => queries.posts.thisPost({ postId: citation.postId }));
  const published = $derived(asPublishedDecisionRecord(postQuery.current?.currentDecision));
  const decision = $derived(published?.id === citation.decisionId ? published : null);

  provideDecisionBlockContext({
    decisions: () => ({
      decision,
      latestRun: null,
      enabled: false,
      pending: false,
      failed: false,
      decided: decision !== null,
      removing: false,
      resolve: () => Promise.resolve(false),
      remove: () => Promise.resolve(false),
    }),
    onUpdate: () => undefined,
    onRequestRemove: () => undefined,
  });
</script>

{#if decision}
  <div class="decision-citation relative mt-2.5 max-w-3xl">
    <a
      href={citation.permalink}
      onclick={onopen}
      class="absolute inset-0 z-10 rounded-xl ring-ring/60 transition-shadow duration-150 hover:ring-2 focus-visible:outline-none focus-visible:ring-2 motion-reduce:transition-none"
    >
      <span class="sr-only">
        {m.palette_answer_open_decision_conversation({ title: citation.title })}
      </span>
    </a>
    <PublishedDecision />
  </div>
{/if}

<style>
  .decision-citation :global(button) {
    position: relative;
    z-index: 20;
  }
</style>
