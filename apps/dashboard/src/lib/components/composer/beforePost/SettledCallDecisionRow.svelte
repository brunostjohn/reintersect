<script lang="ts">
  import type { CallDecisionCitation } from "@reintersect/backend/schema";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { HoverCard, IsPhone, useTimestamp } from "@reintersect/ui";
  import MemorySourceMeta from "$lib/memory/MemorySourceMeta.svelte";

  interface Props {
    citation: CallDecisionCitation;
    onopen: () => void;
  }

  const { citation, onopen }: Props = $props();

  const isPhone = new IsPhone();

  const decidedOn = $derived(new Date(citation.decidedOn));
  const decidedLabel = useTimestamp(() => ({ time: decidedOn, format: "date" }));
  const quote = $derived(citation.quote?.trim() || null);

  const asLinkTrigger = (triggerProps?: Record<string, unknown>) => ({
    ...triggerProps,
    role: undefined,
    "aria-haspopup": undefined,
    "aria-expanded": undefined,
    "aria-controls": undefined,
  });
</script>

{#snippet decisionRow(triggerProps?: Record<string, unknown>)}
  <a
    {...asLinkTrigger(triggerProps)}
    href={citation.permalink}
    class="group flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    onclick={onopen}
  >
    <Phone class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    <span class="min-w-0 flex-1 truncate text-[13px] leading-snug text-foreground">
      {citation.title}
    </span>
    <span class="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
      <span class="hidden @md:block">{m.calls_recap_decision_on_a_call()}</span>
      <span class="hidden @md:block" aria-hidden="true">·</span>
      <time datetime={decidedOn.toISOString()} title={decidedOn.toLocaleString()}>
        {decidedLabel.time}
      </time>
    </span>
    <ArrowUpRight
      class="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      aria-hidden="true"
    />
  </a>
{/snippet}

{#if isPhone.current || quote === null}
  {@render decisionRow()}
{:else}
  <HoverCard.Root openDelay={700} closeDelay={120}>
    <HoverCard.Trigger>
      {#snippet child({ props })}
        {@render decisionRow(props)}
      {/snippet}
    </HoverCard.Trigger>

    <HoverCard.Content
      class="w-[360px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground p-4 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      align="start"
      sideOffset={6}
      role="dialog"
      aria-label={m.calls_panel_context_echo_quote_label()}
    >
      <figure class="flex flex-col gap-3">
        <blockquote class="text-pretty text-[13px] leading-relaxed text-foreground">
          &ldquo;{quote}&rdquo;
        </blockquote>
        {#if citation.sourceLabel}
          <figcaption class="flex min-w-0">
            <MemorySourceMeta kind="call" label={citation.sourceLabel} />
          </figcaption>
        {/if}
      </figure>
    </HoverCard.Content>
  </HoverCard.Root>
{/if}
