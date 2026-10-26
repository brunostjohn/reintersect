<script lang="ts">
  import type { ActivityEntry } from "./types";
  import Hand from "@lucide/svelte/icons/hand";
  import { m } from "@reintersect/copy/messages";
  import { cn, mergeProps, Tooltip } from "@reintersect/ui";
  import CircleHoverCard from "$lib/components/circleAbout/CircleHoverCard.svelte";
  import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";
  import { useRowInteractive } from "$lib/hooks";
  import ActivityEntryPrefetch from "$lib/prefetches/ActivityEntryPrefetch.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import ActivityFace from "./ActivityFace.svelte";
  import ActivitySubjectGlyph from "./ActivitySubjectGlyph.svelte";
  import { namesCircleBesideTitle } from "./activityEntry";
  import { needsYouLabel, reasonText, untitledLabel } from "./activityReasons";
  import { useNamedActivityEntry } from "./activitySubject.svelte";
  import { activityFullTime, activityRowTime } from "./activityTime";
  import { useDmPartner } from "./dmPartner.svelte";

  interface Props {
    entry: ActivityEntry;
    selected?: boolean;
    tabbable?: boolean;
    href?: string;
    onselect?: (event: MouseEvent) => void;
    onkeydown?: (event: KeyboardEvent) => void;
    menuProps?: Record<string, unknown>;
  }

  const {
    entry: source,
    selected = false,
    tabbable,
    href,
    onselect,
    onkeydown,
    menuProps = {},
  }: Props = $props();

  const partner = useDmPartner(() => source);
  const named = useNamedActivityEntry(() => source);
  const intent = usePrefetchIntent();

  let rowElement = $state<HTMLElement | null>(null);

  const interactive = useRowInteractive(() => rowElement);

  const entry = $derived(named.current);
  const focusable = $derived(tabbable ?? selected);
  const unread = $derived(entry.unread);
  const title = $derived(entry.title ?? partner.current?.name ?? untitledLabel(entry.subjectKind));
  const circle = $derived(entry.circle && namesCircleBesideTitle(entry) ? entry.circle : null);
  const needsYou = $derived(entry.needsYou ? needsYouLabel(entry) : null);
  const rowClass = $derived(
    cn(
      "@container/activityrow grid w-full grid-cols-[14px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 rounded-lg px-2.5 py-2 text-start transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      selected
        ? "bg-muted/70 dark:bg-muted/60"
        : "hover:bg-muted/40 data-[row-menu=open]:bg-muted/40",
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
    <ActivitySubjectGlyph {entry} />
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
  <span class="flex h-5 items-center gap-1.5 justify-self-end" data-row-when="">
    {#if unread}
      <span class="sr-only">{m.activity_unread()}</span>
    {/if}
    {#if needsYou}
      <Tooltip.Root>
        <Tooltip.Trigger tabindex={-1}>
          {#snippet child({ props })}
            <span
              {...props}
              role="img"
              aria-label={needsYou}
              class="flex size-4 shrink-0 items-center justify-center text-foreground"
              data-row-needs-you={needsYou}
            >
              <Hand class="size-3.5" strokeWidth={2.25} aria-hidden="true" />
            </span>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content side="left">{needsYou}</Tooltip.Content>
      </Tooltip.Root>
    {/if}
    <time
      datetime={new Date(entry.lastEventAt).toISOString()}
      title={activityFullTime(entry.lastEventAt)}
      class="whitespace-nowrap text-xs tabular-nums text-muted-foreground"
      data-row-time=""
    >
      {activityRowTime(entry.lastEventAt, Date.now())}
    </time>
  </span>

  <span
    class="col-start-2 flex h-4 min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground"
    data-row-reason=""
  >
    {#if entry.actor}
      <span class="flex shrink-0 items-center" data-row-face="">
        <ActivityFace person={entry.actor} sizes="14px" class="size-3.5" />
      </span>
    {/if}
    <span class="truncate" data-row-reason-text="">{reasonText(entry)}</span>
  </span>
  <span
    class="col-start-3 flex h-4 min-w-0 max-w-36 items-center justify-self-end text-xs leading-4 text-muted-foreground"
    data-row-where=""
  >
    {#if circle}
      <CircleHoverCard
        slug={circle.slug}
        link={false}
        live={interactive.ready}
        class="flex min-w-0 items-center gap-1.5"
      >
        <span class="shrink-0" aria-hidden="true">{circle.emoji}</span>
        <span class="max-w-28 truncate [@container_activityrow_(max-width:17.99rem)]:sr-only">
          {circle.name}
        </span>
      </CircleHoverCard>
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
    {...mergeProps(menuProps, { onclick: onselect, onkeydown })}
    bind:this={rowElement}
    type="button"
    class={rowClass}
    aria-current={selected ? "true" : undefined}
    tabindex={focusable ? 0 : -1}
    data-activity-row={entry.id}
    {@attach intent.attach}
  >
    {@render content()}
  </button>
{/if}
