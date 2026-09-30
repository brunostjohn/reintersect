<script lang="ts">
  import type { CallAgendaItem } from "$lib/components/calls/types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import { m } from "@reintersect/copy/messages";
  import { cn, mergeProps } from "@reintersect/ui";
  import { Match } from "effect";
  import ContextQuoteCard from "./ContextQuoteCard.svelte";
  import { CONTEXT_GLYPH, CONTEXT_REVEAL } from "./contextStyles";
  import TickBloom from "./TickBloom.svelte";

  interface Props {
    item: CallAgendaItem;
    ticking?: boolean;
    onopen: () => void;
  }

  const { item, ticking = false, onopen }: Props = $props();

  const ROW =
    "group flex w-full min-w-0 items-start gap-2 rounded-md px-2 py-1.5 text-[13px] leading-snug";

  const covered = $derived(item.coveredAt !== null);
  const quote = $derived(covered ? item.coveredQuote : null);
  const kindLabel = $derived(
    Match.value(item.kind).pipe(
      Match.when("question", () => m.calls_panel_context_agenda_kind_question()),
      Match.when("promise", () => m.calls_panel_context_agenda_kind_promise()),
      Match.when("point", () => m.calls_panel_context_agenda_kind_point()),
      Match.exhaustive,
    ),
  );
</script>

{#snippet content()}
  <span class={CONTEXT_GLYPH}>
    {#if covered}
      <TickBloom blooming={ticking} class="text-muted-foreground" />
    {:else}
      <span
        class="size-3.5 shrink-0 rounded-full border-[1.5px] border-foreground/30"
        aria-hidden="true"
      ></span>
    {/if}
  </span>
  <span class="flex min-w-0 flex-1 flex-col">
    <span
      class={cn(
        "[overflow-wrap:anywhere] [text-wrap:pretty] transition-colors duration-300",
        covered ? "text-muted-foreground" : "text-foreground",
      )}
    >
      <span class="sr-only">{covered ? m.calls_panel_context_section_covered() : kindLabel}: </span>
      {item.text}
    </span>
    <span class={cn(CONTEXT_REVEAL, quote ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
      <span class="min-h-0 overflow-hidden">
        {#if quote}
          <q
            class="mt-0.5 line-clamp-2 text-[12px] leading-snug text-foreground/70 [text-wrap:pretty]"
          >
            {quote}
          </q>
        {/if}
      </span>
    </span>
    <span class="mt-1 text-[11px] leading-4 text-muted-foreground">{item.sourceLabel}</span>
  </span>
  {#if item.permalink}
    <span class={CONTEXT_GLYPH}>
      <ArrowUpRight
        class="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
        aria-hidden="true"
      />
    </span>
  {/if}
{/snippet}

{#snippet link(triggerProps: Record<string, unknown>)}
  <a
    {...mergeProps(triggerProps, {
      onclick: onopen,
      class: cn(
        ROW,
        "transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      ),
    })}
    href={item.permalink ?? undefined}
  >
    {@render content()}
  </a>
{/snippet}

{#if item.permalink && covered && !ticking && item.coveredQuote}
  <ContextQuoteCard
    quote={item.coveredQuote}
    href={item.permalink}
    label={m.calls_panel_context_covered_quote_label()}
    {onopen}
  >
    {#snippet trigger(triggerProps)}
      {@render link(triggerProps)}
    {/snippet}
  </ContextQuoteCard>
{:else if item.permalink}
  {@render link({})}
{:else}
  <div class={ROW}>{@render content()}</div>
{/if}
