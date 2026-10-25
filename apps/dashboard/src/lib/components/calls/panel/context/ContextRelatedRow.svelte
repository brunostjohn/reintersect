<script lang="ts">
  import type { CallRelated } from "@reintersect/backend/schema";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import { m } from "@reintersect/copy/messages";
  import { mergeProps, useTimestamp } from "@reintersect/ui";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import ContextQuoteCard from "./ContextQuoteCard.svelte";
  import { relatedGlyph, relatedKindLabel } from "./callContextModel";
  import { CONTEXT_GLYPH } from "./contextStyles";

  interface Props {
    related: CallRelated;
    onopen: () => void;
  }

  const { related, onopen }: Props = $props();

  const callNoun = useCallNoun();

  const ROW =
    "group flex w-full min-w-0 items-start gap-2 rounded-md px-2 py-1.5 text-[13px] leading-snug transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  const Glyph = $derived(relatedGlyph(related.kind));
  const at = $derived(related.at === null ? null : new Date(related.at));
  const atLabel = useTimestamp(() => ({ time: at ?? new Date(), format: "date" }));
</script>

<ContextQuoteCard
  quote={related.quote}
  href={null}
  label={m.calls_panel_context_echo_quote_label()}
  {onopen}
>
  {#snippet trigger(triggerProps)}
    <a
      {...mergeProps(triggerProps, { onclick: onopen, class: ROW })}
      href={related.permalink}
      target="_blank"
      rel="noopener"
    >
      <span class={CONTEXT_GLYPH} aria-hidden="true">
        <Glyph class="size-3.5 text-muted-foreground" />
      </span>
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="text-foreground [overflow-wrap:anywhere] [text-wrap:pretty]">
          <span class="sr-only">{relatedKindLabel(related.kind, callNoun())}:</span>
          {related.title}
        </span>
        {#if related.quote}
          <q
            class="mt-0.5 line-clamp-2 text-[12px] leading-snug text-foreground/70 [overflow-wrap:anywhere] [text-wrap:pretty]"
          >
            {related.quote}
          </q>
        {/if}
        {#if related.circleName || at}
          <span
            class="mt-1 flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-muted-foreground"
          >
            {#if related.circleName}
              <span class="flex min-w-0 items-center gap-1">
                {#if related.circleEmoji}
                  <span aria-hidden="true" class="shrink-0 text-[11px] leading-none"
                    >{related.circleEmoji}</span
                  >
                {/if}
                <span class="min-w-0 truncate text-foreground/80">{related.circleName}</span>
              </span>
            {/if}
            {#if related.circleName && at}
              <span aria-hidden="true">·</span>
            {/if}
            {#if at}
              <time
                class="shrink-0 tabular-nums"
                datetime={at.toISOString()}
                title={at.toLocaleString()}
              >
                {atLabel.time}
              </time>
            {/if}
          </span>
        {/if}
      </span>
      <span class={CONTEXT_GLYPH} aria-hidden="true">
        <ArrowUpRight
          class="size-3.5 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
        />
      </span>
      <span class="sr-only">{m.common_a11y_opens_in_new_tab()}</span>
    </a>
  {/snippet}
</ContextQuoteCard>
