<script lang="ts">
  import type { SearchAnswerCitation } from "@reintersect/backend/schema";
  import { m } from "@reintersect/copy/messages";
  import { Command, Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { provideDecisionBlockContext } from "$lib/components/teams/postView/decisionBlockContext.svelte";
  import PublishedDecision from "$lib/components/teams/postView/PublishedDecision.svelte";
  import { asPublishedDecisionRecord } from "$lib/components/teams/postView/types";
  import { useZeroQuery } from "$lib/components/zero";
  import { usePostPrefetchIntent } from "$lib/prefetches/usePostPrefetch.svelte";
  import { answerItemValue } from "./answerItems";

  interface Props {
    citation: Extract<SearchAnswerCitation, { kind: "decision" }>;
    onopen: () => void;
  }

  const { citation, onopen }: Props = $props();

  const decisionQuery = useZeroQuery(() =>
    queries.decisions.currentForPost({ postId: citation.postId }),
  );
  const published = $derived(asPublishedDecisionRecord(decisionQuery.current));
  const decision = $derived(published?.id === citation.decisionId ? published : null);
  const prefetch = usePostPrefetchIntent(() => ({
    postId: citation.postId,
    includeAgentRuns: true,
  }));

  provideDecisionBlockContext({
    decisions: () => ({
      decision,
      latestRun: null,
      enabled: false,
      loading: false,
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
  <div class="decision-citation relative mt-2.5 min-w-0 max-w-3xl [overflow-wrap:anywhere]">
    <Command.LinkItem
      {@attach prefetch.intent}
      value={answerItemValue(citation)}
      href={citation.permalink}
      onSelect={onopen}
      class="absolute inset-0 z-10 cursor-pointer rounded-xl p-0 ring-ring/60 transition-shadow duration-150 hover:ring-2 aria-selected:bg-transparent aria-selected:ring-2 motion-reduce:transition-none"
    >
      <span class="sr-only">
        {m.palette_answer_open_decision_conversation({ title: citation.title })}
      </span>
    </Command.LinkItem>
    <PublishedDecision />
  </div>
{:else if decisionQuery.error}
  <p role="alert" class="mt-2.5 text-sm text-muted-foreground">
    {m.circles_decision_viewer_load_failed()}
  </p>
{:else if !decisionQuery.complete}
  <div
    role="status"
    aria-label={m.circles_decision_viewer_loading()}
    class="mt-2.5 flex min-h-48 max-w-3xl flex-col gap-4 rounded-xl border border-border bg-card p-4"
  >
    <Skeleton class="h-3 w-20" />
    <Skeleton class="h-6 w-4/5" />
    <Skeleton class="h-16 w-full" />
  </div>
{/if}

<style>
  .decision-citation :global(button) {
    position: relative;
    z-index: 20;
  }
</style>
