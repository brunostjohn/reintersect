<script lang="ts">
  import type { ActivityEntry } from "./types";
  import { QUALIFIER_CHIP_CLASS } from "@reintersect/connect-svelte/metaChip";
  import { m } from "@reintersect/copy/messages";
  import { cn, Timestamp } from "@reintersect/ui";
  import CircleHoverCard from "$lib/components/circleAbout/CircleHoverCard.svelte";
  import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";
  import { useRowInteractive } from "$lib/hooks";
  import ActivityEntryPrefetch from "$lib/prefetches/ActivityEntryPrefetch.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import ActivityFace from "./ActivityFace.svelte";
  import ActivitySubjectGlyph from "./ActivitySubjectGlyph.svelte";
  import { namesCircleBesideTitle } from "./activityEntry";
  import { reasonText, untitledLabel } from "./activityReasons";
  import { useNamedActivityEntry } from "./activitySubject.svelte";
  import { useDmPartner } from "./dmPartner.svelte";

  interface Props {
    entry: ActivityEntry;
    selected?: boolean;
    tabbable?: boolean;
    href?: string;
    onselect?: (event: MouseEvent) => void;
    onkeydown?: (event: KeyboardEvent) => void;
  }

  const { entry: source, selected = false, tabbable, href, onselect, onkeydown }: Props = $props();

  const partner = useDmPartner(() => source);
  const named = useNamedActivityEntry(() => source);
  const intent = usePrefetchIntent();

  let rowElement = $state<HTMLElement | null>(null);

  const interactive = useRowInteractive(() => rowElement);

  const entry = $derived(named.current);
  const focusable = $derived(tabbable ?? selected);
  const unread = $derived(entry.unread);
  const title = $derived(entry.title ?? partner.current?.name ?? untitledLabel(entry.subjectKind));
  const person = $derived(entry.actor?.id === partner.current?.id ? null : entry.actor);
  const rowClass = $derived(
    cn(
      "grid w-full grid-cols-[14px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 rounded-lg px-2.5 py-2 text-start transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      selected ? "bg-muted/70 dark:bg-muted/60" : "hover:bg-muted/40",
    ),
  );
</script>

{#snippet content()}
  <span
    class="flex h-5 w-3.5 items-center justify-center"
    data-row-icon=""
    data-row-status={entry.phase ?? undefined}
  >
    {#if entry.phase}
      <span class="sr-only">{phaseLabel(entry.phase)}</span>
    {/if}
    {#if partner.current}
      <ActivityFace person={partner.current} sizes="14px" class="size-3.5" />
    {:else}
      <ActivitySubjectGlyph {entry} />
    {/if}
  </span>
  <span
    class={cn(
      "truncate text-[13px] leading-5",
      unread ? "font-semibold text-foreground" : "font-normal text-muted-foreground",
    )}
    data-row-title=""
    data-unread={unread ? "" : undefined}
  >
    {title}
  </span>
  <span class="flex h-5 items-center gap-1.5 justify-self-end">
    {#if unread}
      <span class="sr-only">{m.activity_unread()}</span>
    {/if}
    <Timestamp
      size="xs"
      time={entry.lastEventAt}
      live={false}
      variant="timeOfDay"
      class="tabular-nums text-muted-foreground"
    />
  </span>

  <span
    class="col-span-2 col-start-2 flex h-4 min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground"
    data-row-reason=""
  >
    {#if person}
      <span class="flex shrink-0 items-center" data-row-face="">
        <ActivityFace {person} sizes="14px" class="size-3.5" />
      </span>
    {/if}
    <span class="truncate" data-row-reason-text="">{reasonText(entry)}</span>
    {#if entry.circle && namesCircleBesideTitle(entry) && !entry.needsYou}
      <span class="shrink-0" aria-hidden="true">·</span>
      <CircleHoverCard
        slug={entry.circle.slug}
        link={false}
        live={interactive.ready}
        class="shrink-0"
      >
        {entry.circle.emoji}
        {entry.circle.name}
      </CircleHoverCard>
    {/if}
    {#if entry.needsYou}
      <span
        class={cn(QUALIFIER_CHIP_CLASS, "ms-auto shrink-0 text-foreground")}
        data-row-needs-you=""
      >
        {m.activity_needs_you_chip()}
      </span>
    {/if}
  </span>

  {#if entry.summary}
    <span
      class={cn(
        "col-span-2 col-start-2 line-clamp-2 text-pretty text-xs leading-4",
        unread ? "text-foreground/80" : "text-muted-foreground",
      )}
      data-row-summary=""
    >
      {entry.summary}
    </span>
  {/if}
{/snippet}

{#if intent.active && interactive.ready}
  <ActivityEntryPrefetch entry={source} />
{/if}

{#if href}
  <a
    bind:this={rowElement}
    {href}
    class={rowClass}
    data-activity-row={entry.id}
    onclick={onselect}
    {@attach intent.attach}
  >
    {@render content()}
  </a>
{:else}
  <button
    bind:this={rowElement}
    type="button"
    class={rowClass}
    aria-current={selected ? "true" : undefined}
    tabindex={focusable ? 0 : -1}
    data-activity-row={entry.id}
    onclick={onselect}
    {onkeydown}
    {@attach intent.attach}
  >
    {@render content()}
  </button>
{/if}
