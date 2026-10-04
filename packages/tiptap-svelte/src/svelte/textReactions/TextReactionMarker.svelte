<script lang="ts">
  import type { TextReactionMarkerGroup } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { decodeReactionKey } from "@reintersect/effect/schema/reactionKey";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { cn } from "@reintersect/ui/utils";
  import { Match } from "effect";
  import { useOptionalCustomEmojiAdapter } from "#svelte/nodes/customEmoji/adapter.ts";
  import {
    bubbleOutlinePath,
    markerReactionCount,
    selectMarkerEmojis,
    TEXT_REACTION_BUBBLE_HEIGHT_PX,
    type TextReactionMarkerPosition,
  } from "./textReactionMarkers.ts";

  interface Props {
    group: TextReactionMarkerGroup;
    position: TextReactionMarkerPosition;
    active: boolean;
    onactivate: () => void;
  }

  const { group, position, active, onactivate }: Props = $props();

  const customEmojiAdapter = useOptionalCustomEmojiAdapter();

  let width = $state(0);

  const stack = $derived(selectMarkerEmojis(group.rows));
  const outline = $derived(
    bubbleOutlinePath({ width, placement: position.placement, tailCenter: position.tail.x }),
  );

  const customRecord = (emoji: string) =>
    Match.value(decodeReactionKey(emoji)).pipe(
      Match.tag("unicode", () => undefined),
      Match.tag("custom", ({ customEmojiId }) => customEmojiAdapter?.byId(customEmojiId)),
      Match.exhaustive,
    );
</script>

{#snippet glyph(emoji: string)}
  {@const record = customRecord(emoji)}
  {#if record}
    <CustomEmojiImage
      src={record.src}
      srcset={record.srcset}
      sizes="13px"
      name={record.name}
      style="--emoji-size: 13px"
      muted={record.deletedAt !== null}
    />
  {:else if decodeReactionKey(emoji)._tag === "custom"}
    <span class="font-mono text-[9px] text-muted-foreground">:?:</span>
  {:else}
    {emoji}
  {/if}
{/snippet}

<button
  type="button"
  aria-label={m.text_reactions_marker_label({ count: markerReactionCount(group.rows) })}
  data-active={active}
  style:left="{position.box.left}px"
  style:top="{position.box.top}px"
  bind:clientWidth={width}
  class="group pointer-events-auto absolute inline-flex h-[22px] select-none items-center gap-0 rounded-full px-1.5 before:absolute before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:before:-inset-3"
  onclick={onactivate}
>
  {#if width > 0}
    <svg
      aria-hidden="true"
      {width}
      height={TEXT_REACTION_BUBBLE_HEIGHT_PX}
      viewBox="0 0 {width} {TEXT_REACTION_BUBBLE_HEIGHT_PX}"
      class="pointer-events-none absolute inset-0 overflow-visible fill-[var(--thread-surface,hsl(var(--background)))] stroke-[color:var(--thread-edge,hsl(var(--border)/0.7))] drop-shadow-sm transition-colors group-hover:fill-muted group-hover:stroke-[color:var(--thread-edge-strong,hsl(var(--border)))] group-data-[active=true]:fill-muted group-data-[active=true]:stroke-[color:var(--thread-edge-strong,hsl(var(--border)))]"
    >
      <path d={outline} stroke-width="1" stroke-linejoin="miter" />
    </svg>
  {/if}
  {#each stack.emojis as emoji, index (emoji)}
    <span
      aria-hidden="true"
      class={cn(
        "relative flex size-[18px] items-center justify-center rounded-full bg-[var(--thread-surface,hsl(var(--background)))] text-[13px] leading-none ring-1 ring-[color:var(--thread-surface,hsl(var(--background)))] transition-[background-color,box-shadow] duration-150 group-hover:bg-muted group-hover:ring-muted group-data-[active=true]:bg-muted group-data-[active=true]:ring-muted",
        index > 0 && "-ml-[5px]",
      )}
    >
      {@render glyph(emoji)}
    </span>
  {/each}
  {#if stack.overflow > 0}
    <span
      aria-hidden="true"
      class="relative pl-0.5 text-[11px] font-medium tabular-nums text-muted-foreground"
    >
      +{stack.overflow}
    </span>
  {/if}
</button>
