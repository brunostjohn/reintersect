<script lang="ts">
  import type { LinearCycleDetails } from "@reintersect/effect/schema";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import { m } from "@reintersect/copy/messages";
  import { useIsPhone } from "@reintersect/ui/isMobile";
  import LinearIcon from "./LinearIcon.svelte";
  import { referenceDateRangeLabel, referenceProgressLabel } from "./referenceFormats";
  import {
    REFERENCE_CARD_OPEN_CLASS,
    REFERENCE_CARD_PHONE_OPEN_CLASS,
    REFERENCE_CARD_SEGMENT_CLASS,
  } from "./visual";

  interface Props {
    cycle: LinearCycleDetails;
  }

  const { cycle }: Props = $props();

  const isPhone = useIsPhone();
  const href = $derived(cycle.url ?? undefined);
  const dates = $derived(referenceDateRangeLabel(cycle.startsAt, cycle.endsAt));
  const progress = $derived(referenceProgressLabel(cycle.progress));
  const title = $derived(
    cycle.name ?? m.editor_references_linear_cycle_title({ number: cycle.number }),
  );
  const completion = $derived(
    cycle.issueCounts === null
      ? undefined
      : m.editor_references_linear_cycle_completion({
          completed: cycle.issueCounts.completed,
          total: cycle.issueCounts.total,
        }),
  );
</script>

{#snippet header()}
  <span class="flex shrink-0 [&>svg]:size-3"><LinearIcon /></span>
  <span class="whitespace-nowrap font-medium">{m.editor_references_linear_cycle_label()}</span>
  {#if cycle.team}
    <span class="min-w-0 truncate">{cycle.team}</span>
  {/if}
{/snippet}

{#snippet openLink(cls: string, size: string)}
  <a {href} target="_blank" rel="noopener noreferrer" class={cls}>
    {m.editor_references_linear_open()} <ArrowUpRight class={size} aria-hidden="true" />
  </a>
{/snippet}

<div class="flex min-w-0 flex-col gap-2.5 px-4 pb-3 pt-3.5">
  <div class="flex items-center gap-1.5 text-xs text-muted-foreground">
    {#if href}
      <a
        {href}
        target="_blank"
        rel="noopener noreferrer"
        class="flex min-w-0 items-center gap-1.5 {REFERENCE_CARD_SEGMENT_CLASS}"
      >
        {@render header()}
      </a>
    {:else}
      <span class="flex min-w-0 items-center gap-1.5">{@render header()}</span>
    {/if}
    {#if dates}
      <span class="ml-auto shrink-0 whitespace-nowrap text-muted-foreground/70">{dates}</span>
    {/if}
  </div>

  {#if href}
    <a
      {href}
      target="_blank"
      rel="noopener noreferrer"
      class="block {REFERENCE_CARD_SEGMENT_CLASS}"
    >
      <p class="line-clamp-2 text-[15px] font-medium leading-[1.3] text-foreground">{title}</p>
    </a>
  {:else}
    <p class="line-clamp-2 text-[15px] font-medium leading-[1.3] text-foreground">{title}</p>
  {/if}

  <div class="flex flex-wrap items-center gap-x-[7px] gap-y-1 text-xs text-muted-foreground/80">
    {#if progress}
      <span class="shrink-0 whitespace-nowrap">{progress}</span>
    {/if}
    {#if completion}
      <span class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
        <CircleCheck class="size-3.5 shrink-0" aria-hidden="true" />
        {completion}
      </span>
    {/if}
    {#if href && !isPhone.current}
      {@render openLink(REFERENCE_CARD_OPEN_CLASS, "size-3")}
    {/if}
  </div>

  {#if href && isPhone.current}
    {@render openLink(REFERENCE_CARD_PHONE_OPEN_CLASS, "size-4")}
  {/if}
</div>
