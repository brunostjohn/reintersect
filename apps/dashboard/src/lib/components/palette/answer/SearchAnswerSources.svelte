<script lang="ts">
  import type { SearchAnswerCitation } from "@reintersect/backend/schema";
  import type { PositionedCitation } from "./answerItems";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Brain from "@lucide/svelte/icons/brain";
  import Globe from "@lucide/svelte/icons/globe";
  import MessageCircle from "@lucide/svelte/icons/message-circle";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { faviconSrc, faviconSrcset } from "@reintersect/tiptap-svelte";
  import { Badge, Command, cn } from "@reintersect/ui";
  import { SvelteSet } from "svelte/reactivity";
  import { textWithoutTranscriptMarkers } from "$lib/search/snippet";
  import { answerItemValue, citationKey, isCallCitation } from "./answerItems";
  import SearchAnswerProse from "./SearchAnswerProse.svelte";

  type SourceCitation = Exclude<SearchAnswerCitation, { kind: "decision" }>;
  type PassageCitation = Exclude<SourceCitation, { kind: "link" }>;
  type LinkCitation = Extract<SourceCitation, { kind: "link" }>;
  type MemoryCitationKind = Extract<SearchAnswerCitation, { kind: "memory" }>["memoryKind"];

  interface Props {
    sources: readonly PositionedCitation<SourceCitation>[];
    onOpenCitation: (source: PositionedCitation) => void;
    onOpen?: () => void;
  }

  const { sources, onOpenCitation, onOpen }: Props = $props();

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
  const LINKED_ROW = "group-hover:bg-muted/50 group-has-[[data-selected]]:bg-muted/50";
  const OVERLAY =
    "absolute inset-0 z-10 cursor-pointer rounded-lg p-0 aria-selected:bg-transparent aria-selected:ring-2 aria-selected:ring-inset aria-selected:ring-ring/50";
  const TITLE =
    "line-clamp-2 block text-[13px] leading-snug text-foreground [overflow-wrap:anywhere]";

  const failedFavicons = new SvelteSet<string>();

  const citationDate = (date: number) =>
    new Date(date).toLocaleDateString(undefined, { day: "numeric", month: "short" });

  const sourceMeta = (citation: PassageCitation) =>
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

  const hrefOf = (citation: SourceCitation) =>
    citation.kind === "link" ? citation.url : citation.permalink;
</script>

{#snippet passageBody(citation: PassageCitation, linked: boolean)}
  {#if isCallCitation(citation)}
    <Phone class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  {:else if citation.kind === "memory"}
    <Brain class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  {:else}
    <MessageCircle class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  {/if}
  <div class="min-w-0 flex-1">
    {#if citation.kind === "memory"}
      <SearchAnswerProse content={citation.text} class="text-[13px] text-foreground" {onOpen} />
    {:else}
      <span class={TITLE} title={citation.title}>{citation.title}</span>
    {/if}
    <span
      class="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground [overflow-wrap:anywhere]"
    >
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
      <SearchAnswerProse
        content={textWithoutTranscriptMarkers(citation.snippet)}
        class="mt-1 line-clamp-2 text-[13px] text-muted-foreground"
        {onOpen}
      />
    {/if}
  </div>
  {#if linked}
    <ArrowUpRight
      class="mt-0.5 size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-has-[[data-selected]]:opacity-100"
      aria-hidden="true"
    />
  {/if}
{/snippet}

{#snippet linkBody(citation: LinkCitation)}
  {@const favicon = citation.favicon
    ? { faviconId: citation.favicon.id, iconKey: citation.favicon.key }
    : undefined}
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
    <span class="{TITLE} underline-offset-2 group-hover:underline" title={citation.url}>
      {citation.title}
    </span>
    <span class="mt-0.5 block text-[11px] text-muted-foreground [overflow-wrap:anywhere]">
      {m.palette_answer_link_citation_site({ siteName: citation.siteName })}
    </span>
    {#if citation.snippet}
      <SearchAnswerProse
        content={citation.snippet}
        class="mt-1 line-clamp-2 text-[13px] text-muted-foreground"
        {onOpen}
      />
    {/if}
  </div>
  <ArrowUpRight
    class="mt-0.5 size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-has-[[data-selected]]:opacity-100"
    aria-hidden="true"
  />
{/snippet}

<h3 class="mt-3 text-[11px] font-medium text-muted-foreground">
  {m.palette_answer_sources_heading()}
</h3>
<ul class="mt-1 divide-y divide-border/60">
  {#each sources as { citation, position } (citationKey(citation))}
    {@const href = hrefOf(citation)}
    <li class="min-w-0">
      <div class="group relative -mx-2">
        {#if href}
          <Command.LinkItem
            value={answerItemValue(citation)}
            {href}
            target={citation.kind === "link" ? "_blank" : undefined}
            rel={citation.kind === "link" ? "noopener noreferrer" : undefined}
            onSelect={() => onOpenCitation({ citation, position })}
            class={OVERLAY}
          >
            <span class="sr-only"
              >{m.palette_answer_open_source({ title: sourceTitle(citation) })}</span
            >
          </Command.LinkItem>
        {/if}
        <div class={cn(ROW, href && LINKED_ROW)}>
          {#if citation.kind === "link"}
            {@render linkBody(citation)}
          {:else}
            {@render passageBody(citation, href !== null)}
          {/if}
        </div>
      </div>
    </li>
  {/each}
</ul>
