<script lang="ts">
  import type { SearchAnswer, SearchAnswerCitation } from "@reintersect/backend/schema";
  import type { PositionedCitation } from "./answerItems";
  import type { SearchAnswerState } from "./useSearchAnswer.svelte";
  import MessageSquareText from "@lucide/svelte/icons/message-square-text";
  import { m } from "@reintersect/copy/messages";
  import { Button, Command, cn, ScrollArea, syncShimmerPhase } from "@reintersect/ui";
  import { analytics } from "$lib/analytics";
  import {
    ANSWER_PROSE_ITEM,
    ANSWER_RETRY_ITEM,
    captureCitationOpen,
    citationKey,
    isCallCitation,
  } from "./answerItems";
  import { scrollProseWithArrows } from "./proseArrowScroll";
  import SearchAnswerDecision from "./SearchAnswerDecision.svelte";
  import SearchAnswerProse from "./SearchAnswerProse.svelte";
  import SearchAnswerSources from "./SearchAnswerSources.svelte";

  type DecisionCitation = Extract<SearchAnswerCitation, { kind: "decision" }>;
  type SourceCitation = Exclude<SearchAnswerCitation, { kind: "decision" }>;

  interface Props {
    answer: SearchAnswer | null;
    query: string;
    retry: () => void;
    state: SearchAnswerState;
    phone?: boolean;
    onOpen?: () => void;
    onPointerMove?: () => void;
  }

  const { answer, query, retry, state, phone = false, onOpen, onPointerMove }: Props = $props();

  const capturedQueries = new Set<string>();

  const shown = $derived(state === "answering" || state === "populated" || state === "error");
  const citations = $derived(answer?.citations ?? []);
  const decisions = $derived(
    citations.flatMap((citation, position): PositionedCitation<DecisionCitation>[] =>
      citation.kind === "decision" ? [{ citation, position }] : [],
    ),
  );
  const sources = $derived(
    citations.flatMap((citation, position): PositionedCitation<SourceCitation>[] =>
      citation.kind === "decision" ? [] : [{ citation, position }],
    ),
  );

  const openCitation = (source: PositionedCitation) => {
    captureCitationOpen({ ...source, query });
    onOpen?.();
  };

  $effect(() => {
    if (state !== "populated" || !answer) return;
    if (capturedQueries.has(query)) return;

    capturedQueries.add(query);
    analytics.capture("search_answer_shown", {
      query_length: query.length,
      search_surface: "palette",
      citation_count: citations.length,
      memory_citation_count: citations.filter(({ kind }) => kind === "memory").length,
      conversation_citation_count: citations.filter(({ kind }) => kind === "conversation").length,
      call_citation_count: citations.filter(isCallCitation).length,
      link_citation_count: citations.filter(({ kind }) => kind === "link").length,
      latency_ms: answer.latencyMs,
      model_provider: answer.modelProvider,
      prompt_version: answer.promptVersion,
    });
  });
</script>

{#if shown}
  <section
    aria-label={m.palette_answer_heading()}
    class="w-full min-w-0 shrink-0 px-4 pb-2 pt-3"
    onpointermovecapture={onPointerMove}
  >
    <div class="overflow-hidden rounded-xl border border-border/70 bg-muted/20">
      <div class="flex min-h-5 items-center justify-between gap-3 px-4 pt-3.5">
        <h2
          class="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
        >
          <MessageSquareText class="size-3.5" aria-hidden="true" />
          {m.palette_answer_heading()}
        </h2>
        {#if state === "answering"}
          <span role="status" class="text-[11px] text-muted-foreground">
            {m.palette_answer_finding()}
          </span>
        {:else if state === "populated" && citations.length > 0}
          <span class="text-[11px] tabular-nums text-muted-foreground">
            {m.palette_answer_source_count({ count: citations.length })}
          </span>
        {/if}
      </div>

      <ScrollArea.Root
        type="auto"
        class={cn(
          "min-h-0 w-full rounded-b-xl [&_[data-scroll-area-viewport]]:overscroll-contain",
          phone ? "max-h-[min(15rem,30dvh)]" : "max-h-[min(18rem,34dvh)]",
        )}
        scrollbarYClasses="my-1.5 mr-0.5 w-1.5 border-0 p-0"
      >
        <div class="min-w-0 px-4 pb-3.5">
          {#if state === "error"}
            <div class="mt-2 flex flex-wrap items-center gap-3">
              <p class="text-[13px] text-muted-foreground">{m.palette_answer_failed()}</p>
              <Command.Item value={ANSWER_RETRY_ITEM} onSelect={retry}>
                {#snippet child({ props })}
                  <Button
                    {...props}
                    size="sm"
                    variant="outline"
                    class="aria-selected:ring-2 aria-selected:ring-ring/60"
                  >
                    {m.common_actions_try_again()}
                  </Button>
                {/snippet}
              </Command.Item>
            </div>
          {:else if state === "answering"}
            <div
              class="mt-2 flex max-w-3xl flex-col gap-2.5 py-[5px]"
              aria-hidden="true"
              {@attach syncShimmerPhase}
            >
              <span class="shimmer-block block h-3 w-11/12 rounded bg-muted"></span>
              <span class="shimmer-block block h-3 w-3/5 rounded bg-muted"></span>
            </div>
          {:else if answer}
            <Command.Item value={ANSWER_PROSE_ITEM}>
              {#snippet child({ props })}
                <div
                  {...props}
                  {@attach scrollProseWithArrows}
                  class="-mx-2 mt-1 rounded-lg px-2 py-1 aria-selected:ring-2 aria-selected:ring-inset aria-selected:ring-ring/50"
                >
                  <SearchAnswerProse
                    content={answer.answer}
                    class="max-w-3xl text-pretty text-[15px]"
                    {onOpen}
                  />
                </div>
              {/snippet}
            </Command.Item>

            {#each decisions as { citation, position } (citationKey(citation))}
              <SearchAnswerDecision
                {citation}
                onopen={() => openCitation({ citation, position })}
              />
            {/each}

            {#if sources.length > 0}
              <SearchAnswerSources {sources} onOpenCitation={openCitation} {onOpen} />
            {/if}
          {/if}
        </div>
      </ScrollArea.Root>
    </div>
  </section>
{/if}
