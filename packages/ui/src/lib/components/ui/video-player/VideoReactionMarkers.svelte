<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { VideoMarkerCluster, VideoMarkerRow } from "./clusterMarkers.ts";
  import type {
    VideoMarker,
    VideoReactionEmoji,
    VideoReactionEmojiResolver,
    VideoReactionToggle,
  } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
  import { Array, Match, Option, Order, pipe } from "effect";
  import { CustomEmojiImage } from "#lib/components/emojiPicker/customEmojiImage.js";
  import * as Avatar from "#lib/components/ui/avatar/index.js";
  import * as HoverCard from "#lib/components/ui/hover-card/index.js";
  import { COMPACT_MENU_CONTENT_CLASS } from "#lib/components/ui/menuAppearance.js";
  import * as Popover from "#lib/components/ui/popover/index.js";
  import { Skeleton } from "#lib/components/ui/skeleton/index.js";
  import { cn } from "#lib/utils.js";
  import { clusterMarkers } from "./clusterMarkers.ts";
  import { FLOATING_SURFACE_CLASS } from "./glass.ts";

  interface Props {
    markers: ReadonlyArray<VideoMarker>;
    durationMs: number;
    previewTimeMs?: number | null;
    phone?: boolean;
    resolveEmoji?: VideoReactionEmojiResolver;
    onToggle?: (toggle: VideoReactionToggle) => void;
    class?: string;
  }

  const PREVIEW_RADIUS_PX = 12;
  const MAX_LISTED_PEOPLE = 6;
  const MAX_SUMMARY_PEOPLE = 2;
  const MAX_ROW_AVATARS = 3;
  const MAX_STACKED_EMOJIS = 3;
  const STACKED_EMOJIS_WITH_OVERFLOW = 2;
  const PANEL_SIDE_OFFSET_PX = 8;
  const PANEL_COLLISION_PADDING_PX = 8;

  const {
    markers,
    durationMs,
    previewTimeMs = null,
    phone = false,
    resolveEmoji = (reactionKey) => ({ kind: "unicode", value: reactionKey }),
    onToggle,
    class: className,
  }: Props = $props();

  let trackWidthPx = $state(0);

  const measureTrack: Attachment<HTMLElement> = (node) => {
    trackWidthPx = node.clientWidth;

    const observer = new ResizeObserver((entries) => {
      trackWidthPx = entries[0]?.contentRect.width ?? node.clientWidth;
    });

    observer.observe(node);

    return () => observer.disconnect();
  };

  const emojiLabel = (emoji: VideoReactionEmoji) =>
    Match.value(emoji).pipe(
      Match.discriminatorsExhaustive("kind")({
        unicode: ({ value }) => value,
        image: ({ name }) => `:${name}:`,
      }),
    );

  const describePeople = (items: ReadonlyArray<VideoMarker>, limit: number) => {
    const names = Array.dedupe(
      Array.filterMap(items, (item) => Option.fromNullable(item.actorName)),
    );
    const [first = "", second] = names;

    if (names.length > limit) {
      return m.video_reaction_markers_people_overflow({
        names: Array.take(names, limit).join(", "),
        count: names.length - limit,
      });
    }

    return names.length === 2 && second !== undefined
      ? m.video_reaction_markers_people_pair({ first, second })
      : names.join(", ");
  };

  const initialsOf = (name: string) =>
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase();

  const periodLabel = (cluster: VideoMarkerCluster) =>
    cluster.items.length === 1
      ? formatVideoTimestamp(cluster.timeMs)
      : m.video_reaction_markers_period({
          start: formatVideoTimestamp(cluster.startMs),
          end: formatVideoTimestamp(cluster.endMs),
        });

  const toRowView = (cluster: VideoMarkerCluster, row: VideoMarkerRow) => {
    const emoji = resolveEmoji(row.emoji);
    const timeMs = row.own?.timeMs ?? cluster.timeMs;
    const labelOptions = {
      emoji: emojiLabel(emoji),
      time: formatVideoTimestamp(timeMs),
      count: row.items.length,
    };

    return {
      ...row,
      resolved: emoji,
      toggle: { emoji: row.emoji, timeMs, ownReactionId: row.own?.id ?? null },
      avatars: Array.take(
        Array.dedupeWith(
          row.items,
          (left, right) => left.actorName !== undefined && left.actorName === right.actorName,
        ),
        MAX_ROW_AVATARS,
      ),
      summary: describePeople(row.items, MAX_SUMMARY_PEOPLE),
      label: row.own
        ? m.video_reaction_markers_remove_label(labelOptions)
        : m.video_reaction_markers_add_label(labelOptions),
    };
  };

  const clusters = $derived(
    Array.map(clusterMarkers({ markers, durationMs, trackWidthPx }), (cluster) => {
      const rows = Array.map(cluster.rows, (row) => toRowView(cluster, row));
      const period = periodLabel(cluster);
      const overflowing = rows.length > MAX_STACKED_EMOJIS;

      return {
        ...cluster,
        rows,
        period,
        stacked: overflowing ? Array.take(rows, STACKED_EMOJIS_WITH_OVERFLOW) : rows,
        overflow: overflowing ? rows.length - STACKED_EMOJIS_WITH_OVERFLOW : 0,
        own: Array.some(cluster.items, (item) => item.own),
        label: m.video_reaction_markers_label({
          emoji: Array.map(rows, (row) => emojiLabel(row.resolved)).join(", "),
          time: period,
          people: describePeople(cluster.items, MAX_LISTED_PEOPLE),
        }),
      };
    }),
  );

  type Cluster = (typeof clusters)[number];
  type RowView = Cluster["rows"][number];

  const previewKey = $derived.by(() => {
    if (previewTimeMs == null || durationMs <= 0 || trackWidthPx <= 0) return null;

    const previewPct = (previewTimeMs / durationMs) * 100;
    const radiusPct = (PREVIEW_RADIUS_PX / trackWidthPx) * 100;

    return pipe(
      Array.filter(clusters, (cluster) => Math.abs(cluster.leftPct - previewPct) <= radiusPct),
      Array.sort(
        Order.mapInput(Order.number, (cluster: Cluster) => Math.abs(cluster.leftPct - previewPct)),
      ),
      Array.head,
      Option.match({ onNone: () => null, onSome: (cluster) => cluster.key }),
    );
  });

  const markerClass = (cluster: Cluster) =>
    cn(
      FLOATING_SURFACE_CLASS,
      "pointer-events-auto relative inline-flex h-[22px] origin-bottom select-none items-center gap-0 px-1.5 outline-none transition-colors motion-safe:transition-transform motion-safe:duration-150 focus-visible:ring-2 focus-visible:ring-ring",
      cluster.own &&
        "before:absolute before:-bottom-[5.25px] before:left-1/2 before:size-1 before:-translate-x-1/2 before:rounded-full before:bg-foreground/70",
      cluster.key === previewKey && "motion-safe:scale-110",
      phone && "after:absolute after:-inset-2.5 after:content-['']",
      "[media-controller[userinactive]:not([mediapaused])_&]:pointer-events-none",
    );

  const chipClass = (row: RowView) =>
    cn(
      "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-60",
      row.own
        ? "border-transparent bg-primary/10 ring-1 ring-primary/40 enabled:hover:bg-primary/15"
        : "border-border/70 bg-muted/40 enabled:hover:bg-muted/70",
    );

  const panelClass = cn(COMPACT_MENU_CONTENT_CLASS, "mt-0 w-auto min-w-48 max-w-72 p-1");
</script>

{#snippet glyph(emoji: VideoReactionEmoji, sizePx: number)}
  {#if emoji.kind === "image"}
    <CustomEmojiImage
      src={emoji.src}
      srcset={emoji.srcset}
      sizes="{sizePx}px"
      name={emoji.name}
      muted={emoji.muted}
      style="--emoji-size: {sizePx}px; vertical-align: 0"
    />
  {:else}
    {emoji.value}
  {/if}
{/snippet}

{#snippet face(cluster: Cluster)}
  {#each cluster.stacked as row, index (row.emoji)}
    <span
      aria-hidden="true"
      class={cn(
        "relative flex size-[18px] items-center justify-center rounded-full text-[13px] leading-none",
        index > 0 && "-ml-[5px]",
      )}
    >
      {@render glyph(row.resolved, 13)}
    </span>
  {/each}
  {#if cluster.overflow > 0}
    <span
      aria-hidden="true"
      class="relative pl-0.5 text-[11px] font-medium tabular-nums text-muted-foreground"
    >
      +{cluster.overflow}
    </span>
  {/if}
{/snippet}

{#snippet panel(cluster: Cluster)}
  <p class="px-2 pt-1 text-[11px] font-medium tabular-nums text-muted-foreground">
    {cluster.period}
  </p>
  <div
    class="grid auto-rows-[minmax(1.75rem,auto)] grid-cols-[auto_3.5rem_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1.5 px-1.5 py-1"
  >
    {#each cluster.rows as row (row.emoji)}
      <button
        type="button"
        class={chipClass(row)}
        aria-label={row.label}
        aria-pressed={row.own !== null}
        disabled={onToggle === undefined}
        onclick={() => onToggle?.(row.toggle)}
      >
        <span class="inline-flex text-[13px] leading-none" aria-hidden="true">
          {@render glyph(row.resolved, 14)}
        </span>
        <span class="text-xs font-medium leading-none tabular-nums" aria-hidden="true">
          {row.items.length}
        </span>
      </button>
      <span class="flex items-center" aria-hidden="true">
        {#each row.avatars as item, index (item.id)}
          <Avatar.Root
            class={cn("size-[18px] ring-1 ring-primary-foreground", index > 0 && "-ml-1.5")}
          >
            {#if item.actorName && item.actorImage}
              <Avatar.Image src={item.actorImage} alt="" />
            {/if}
            <Avatar.Fallback class="text-[8px] font-medium text-muted-foreground">
              {#if item.actorName === undefined}
                <Skeleton tag="span" class="size-full rounded-full" />
              {:else}
                {initialsOf(item.actorName)}
              {/if}
            </Avatar.Fallback>
          </Avatar.Root>
        {/each}
      </span>
      <span class="min-w-0 truncate text-[13px] leading-5 text-muted-foreground">
        {#if row.summary}
          {row.summary}
        {:else}
          <Skeleton tag="span" class="inline-block h-4 w-24 rounded-sm align-middle" />
        {/if}
      </span>
    {/each}
  </div>
{/snippet}

<div
  {@attach measureTrack}
  class={cn("pointer-events-none absolute inset-0", className)}
  data-video-reaction-markers
>
  {#each clusters as cluster (cluster.key)}
    <div class="absolute bottom-[calc(50%+6px)] -translate-x-1/2" style:left="{cluster.leftPct}%">
      {#if phone}
        <Popover.Root>
          <Popover.Trigger class={markerClass(cluster)} aria-label={cluster.label}>
            {@render face(cluster)}
          </Popover.Trigger>
          <Popover.Content
            side="bottom"
            sideOffset={PANEL_SIDE_OFFSET_PX}
            collisionPadding={PANEL_COLLISION_PADDING_PX}
            class={panelClass}
          >
            {@render panel(cluster)}
          </Popover.Content>
        </Popover.Root>
      {:else}
        <HoverCard.Root openDelay={150} closeDelay={100}>
          <HoverCard.Trigger>
            {#snippet child({ props })}
              <button
                {...props}
                type="button"
                class={markerClass(cluster)}
                aria-label={cluster.label}
              >
                {@render face(cluster)}
              </button>
            {/snippet}
          </HoverCard.Trigger>
          <HoverCard.Content
            side="bottom"
            sideOffset={PANEL_SIDE_OFFSET_PX}
            collisionPadding={PANEL_COLLISION_PADDING_PX}
            class={panelClass}
          >
            {@render panel(cluster)}
          </HoverCard.Content>
        </HoverCard.Root>
      {/if}
    </div>
  {/each}
</div>
