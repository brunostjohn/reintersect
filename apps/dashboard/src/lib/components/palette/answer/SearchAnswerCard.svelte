<script lang="ts">
  import type { SearchAnswer, SearchAnswerCitation } from "@reintersect/backend/schema";
  import type { SearchAnswerState } from "./useSearchAnswer.svelte";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Brain from "@lucide/svelte/icons/brain";
  import Globe from "@lucide/svelte/icons/globe";
  import MessageCircle from "@lucide/svelte/icons/message-circle";
  import MessageSquareText from "@lucide/svelte/icons/message-square-text";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { faviconSrc, faviconSrcset } from "@reintersect/tiptap-svelte";
  import { Badge, Button } from "@reintersect/ui";
  import { Match } from "effect";
  import { SvelteSet } from "svelte/reactivity";
  import { analytics } from "$lib/analytics";
  import { isCallSource } from "$lib/memory/callSource";
  import SearchAnswerDecision from "./SearchAnswerDecision.svelte";

  type SourceCitation = Exclude<SearchAnswerCitation, { kind: "decision" | "link" }>;
  type LinkCitation = Extract<SearchAnswerCitation, { kind: "link" }>;
  type MemoryCitationKind = Extract<SearchAnswerCitation, { kind: "memory" }>["memoryKind"];

  interface Props {
    answer: SearchAnswer | null;
    query: string;
    retry: () => void;
    state: SearchAnswerState;
    onOpen?: () => void;
  }

  const { answer, query, retry, state, onOpen }: Props = $props();

  const MEMORY_KIND_LABELS: Record<MemoryCitationKind, string> = {
    commitment: m.palette_answer_memory_kind_commitment(),
    decision: m.common_labels_decision(),
    knowledge: m.palette_answer_memory_kind_knowledge(),
    personal: m.palette_answer_memory_kind_personal(),
    preference: m.palette_answer_memory_kind_preference(),
    profile: m.common_labels_profile(),
    work_state: m.palette_answer_memory_kind_work_state(),
  };
  const ROW =
    "flex items-start gap-2.5 rounded-lg px-2 py-2 text-left transition-colors duration-150";
  const LINKED_ROW = "group-hover:bg-muted/50 group-focus-within:bg-muted/50";
  const PROSE = "compactProse pt-0 [&_:is(ol,ul)]:my-1 [&_pre]:my-1 [&_pre]:text-[0.85em]";
  const capturedQueries = new Set<string>();

  const markdownModule = import("$lib/components/agents/mdx/AgentMarkdown.svelte");

  const citations = $derived(answer?.citations ?? []);
  const decisions = $derived(
    citations.flatMap((citation, position) =>
      citation.kind === "decision" ? [{ citation, position }] : [],
    ),
  );
  const sources = $derived(
    citations.flatMap((citation, position) =>
      citation.kind === "decision" ? [] : [{ citation, position }],
    ),
  );
  const sourceCount = $derived(citations.length);

  const isCallCitation = (citation: SearchAnswerCitation) =>
    Match.value(citation).pipe(
      Match.when({ kind: "memory" }, ({ permalink, sourceKind }) =>
        isCallSource({ permalink, sourceKind }),
      ),
      Match.when({ kind: "conversation" }, ({ conversationKind }) => conversationKind === "call"),
      Match.orElse(() => false),
    );

  const citationKey = (citation: SearchAnswerCitation) => {
    if (citation.kind === "memory") return `memory:${citation.memoryId}`;
    if (citation.kind === "decision") return `decision:${citation.decisionId}`;
    if (citation.kind === "link") return `link:${citation.connectorResourceId}`;

    return `post:${citation.conversationId}`;
  };

  const citationDate = (date: number) =>
    new Date(date).toLocaleDateString(undefined, { day: "numeric", month: "short" });

  const sourceMeta = (citation: SourceCitation) =>
    citation.kind === "memory"
      ? [
          MEMORY_KIND_LABELS[citation.memoryKind],
          m.palette_answer_recorded_on({ date: citationDate(citation.recordedOn) }),
          ...(citation.sourceLabel ? [citation.sourceLabel] : []),
        ]
      : [
          ...(isCallCitation(citation) ? [] : [m.palette_answer_source_conversation()]),
          citationDate(citation.date),
        ];

  const sourceTitle = (citation: SourceCitation) =>
    citation.kind === "memory"
      ? (citation.sourceLabel ?? m.palette_answer_memory_source_fallback())
      : citation.title;

  const openCitation = (citation: SearchAnswerCitation, position: number) => {
    analytics.capture("search_answer_clicked", {
      citation_kind: isCallCitation(citation) ? "call" : citation.kind,
      position,
      query_length: query.length,
      search_surface: "palette",
    });
    onOpen?.();
  };

  const failedFavicons = new SvelteSet<string>();

  const openOnChipFollow = (citation: LinkCitation, position: number) => (node: Element) => {
    const handle = (event: Event) => {
      if (event.defaultPrevented) return;

      const target = event.target instanceof Element ? event.target.closest("a[href]") : null;

      if (target instanceof HTMLAnchorElement) openCitation(citation, position);
    };

    node.addEventListener("click", handle);

    return () => node.removeEventListener("click", handle);
  };

  const handOffOnLink = (node: Element) => {
    const handle = (event: Event) => {
      if (!(event instanceof MouseEvent)) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }

      const target = event.target instanceof Element ? event.target.closest("a[href]") : null;

      if (target instanceof HTMLAnchorElement && target.target !== "_blank") onOpen?.();
    };

    node.addEventListener("click", handle);

    return () => node.removeEventListener("click", handle);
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

{#snippet prose(content: string, frame: string)}
  <div class="answerProse {frame}" {@attach handOffOnLink}>
    {#await markdownModule}
      <p class="whitespace-pre-wrap">{content}</p>
    {:then { default: AgentMarkdown }}
      <AgentMarkdown {content} class={PROSE} />
    {:catch}
      <p class="whitespace-pre-wrap">{content}</p>
    {/await}
  </div>
{/snippet}

{#snippet sourceBody(citation: SourceCitation, linked: boolean)}
  {#if isCallCitation(citation)}
    <Phone class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  {:else if citation.kind === "memory"}
    <Brain class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  {:else}
    <MessageCircle class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  {/if}
  <div class="min-w-0 flex-1">
    {#if citation.kind === "memory"}
      {@render prose(citation.text, "text-[13px] text-foreground")}
    {:else}
      <span class="block text-[13px] leading-snug text-foreground">{citation.title}</span>
    {/if}
    <span class="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
      {#if citation.kind === "conversation" && isCallCitation(citation)}
        <Badge
          variant="secondary"
          class="shrink-0 rounded-full px-1.5 py-0 text-[11px] font-medium leading-4"
        >
          {m.palette_answer_source_call()}
        </Badge>
      {/if}
      <span class="min-w-0">{sourceMeta(citation).join(" · ")}</span>
    </span>
    {#if citation.kind === "conversation" && citation.snippet}
      {@render prose(citation.snippet, "mt-1 line-clamp-2 text-[13px] text-muted-foreground")}
    {/if}
  </div>
  {#if linked}
    <ArrowUpRight
      class="mt-0.5 size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
      aria-hidden="true"
    />
  {/if}
{/snippet}

{#snippet linkSource(citation: LinkCitation, position: number)}
  {@const favicon = citation.favicon
    ? { faviconId: citation.favicon.id, iconKey: citation.favicon.key }
    : undefined}
  <div class={ROW}>
    {#if favicon && !failedFavicons.has(citation.connectorResourceId)}
      <img
        src={faviconSrc({ ...favicon, size: 32 })}
        srcset={faviconSrcset(favicon)}
        alt=""
        width="16"
        height="16"
        loading="lazy"
        decoding="async"
        draggable="false"
        class="mt-0.5 size-4 shrink-0 rounded-[3px]"
        onerror={() => failedFavicons.add(citation.connectorResourceId)}
      >
    {:else}
      <Globe class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    {/if}
    <div class="min-w-0 flex-1">
      <span
        class="block min-w-0 text-[13px] leading-snug"
        {@attach openOnChipFollow(citation, position)}
      >
        <a
          href={citation.url}
          target="_blank"
          rel="noopener noreferrer"
          class="text-foreground hover:underline underline-offset-2"
          >{citation.title}</a
        >
      </span>
      <span class="mt-0.5 block text-[11px] text-muted-foreground"
        >{m.palette_answer_link_citation_site({ siteName: citation.siteName })}</span
      >
      {#if citation.snippet}
        {@render prose(citation.snippet, "mt-1 line-clamp-2 text-[13px] text-muted-foreground")}
      {/if}
    </div>
  </div>
{/snippet}

{#if state === "populated" || state === "error"}
  <section aria-label={m.palette_answer_heading()} class="w-full shrink-0 px-4 pb-2 pt-3">
    <div class="rounded-xl border border-border/70 bg-muted/20 px-4 py-3.5">
      <div class="flex items-center justify-between gap-3">
        <h2
          class="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
        >
          <MessageSquareText class="size-3.5" aria-hidden="true" />
          {m.palette_answer_heading()}
        </h2>
        {#if state === "populated" && sourceCount > 0}
          <span class="text-[11px] tabular-nums text-muted-foreground">
            {m.palette_answer_source_count({ count: sourceCount })}
          </span>
        {/if}
      </div>

      {#if state === "error"}
        <div class="mt-2 flex flex-wrap items-center gap-3">
          <p class="text-[13px] text-muted-foreground">{m.palette_answer_failed()}</p>
          <Button size="sm" variant="outline" onclick={retry}
            >{m.common_actions_try_again()}</Button
          >
        </div>
      {:else if answer}
        {@render prose(answer.answer, "mt-2 max-w-3xl text-pretty text-[15px]")}

        {#each decisions as { citation, position } (citationKey(citation))}
          <SearchAnswerDecision {citation} onopen={() => openCitation(citation, position)} />
        {/each}

        {#if sources.length > 0}
          <h3 class="mt-3 text-[11px] font-medium text-muted-foreground">
            {m.palette_answer_sources_heading()}
          </h3>
          <ul class="mt-1 divide-y divide-border/60">
            {#each sources as { citation, position } (citationKey(citation))}
              <li class="min-w-0">
                <div class="group relative -mx-2">
                  {#if citation.kind === "link"}
                    {@render linkSource(citation, position)}
                  {:else if citation.permalink}
                    <a
                      href={citation.permalink}
                      class="absolute inset-0 z-10 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                      onclick={() => openCitation(citation, position)}
                    >
                      <span class="sr-only">
                        {m.palette_answer_open_source({ title: sourceTitle(citation) })}
                      </span>
                    </a>
                    <div class="{ROW} {LINKED_ROW}">{@render sourceBody(citation, true)}</div>
                  {:else}
                    <div class={ROW}>{@render sourceBody(citation, false)}</div>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      {/if}
    </div>
  </section>
{/if}

<style>
  .answerProse :global(a),
  .answerProse :global(button) {
    position: relative;
    z-index: 20;
  }
</style>
