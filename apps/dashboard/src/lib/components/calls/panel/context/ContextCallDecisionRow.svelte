<script lang="ts">
  import type { CallDecisionCitation } from "./types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { mergeProps, useTimestamp } from "@reintersect/ui";
  import ContextQuoteCard from "./ContextQuoteCard.svelte";

  interface Props {
    citation: CallDecisionCitation;
    onopen: () => void;
  }

  const { citation, onopen }: Props = $props();

  const decidedOn = $derived(new Date(citation.decidedOn));
  const decidedLabel = useTimestamp(() => ({ time: decidedOn, format: "date" }));
</script>

<ContextQuoteCard
  quote={citation.quote}
  href={citation.permalink}
  label={m.calls_panel_context_decision_quote_label({ title: citation.title })}
  {onopen}
>
  {#snippet trigger(triggerProps)}
    <a
      {...mergeProps(triggerProps, {
        onclick: onopen,
        class:
          "group flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      })}
      href={citation.permalink ?? undefined}
    >
      <Phone
        class="size-3.5 shrink-0 text-muted-foreground"
        aria-label={m.calls_panel_context_settled_on_call()}
      />
      <span class="min-w-0 flex-1 truncate text-[13px] leading-snug text-foreground">
        {citation.title}
      </span>
      <time
        class="shrink-0 text-[11px] text-muted-foreground"
        datetime={decidedOn.toISOString()}
        title={decidedOn.toLocaleString()}
      >
        {decidedLabel.time}
      </time>
      <ArrowUpRight
        class="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
        aria-hidden="true"
      />
    </a>
  {/snippet}
</ContextQuoteCard>
