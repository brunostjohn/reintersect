<script lang="ts">
  import type { CallTileDisplay } from "$lib/components/replica/types";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import { clamp01 } from "$lib/components/replica/base/motion";
  import { TARGETS } from "$lib/components/replica/targets";
  import { PEOPLE } from "$lib/story/fixtures";
  import CallGlyph from "./CallGlyph.svelte";
  import { CALL_COPY } from "./strings";

  interface Props {
    tile: CallTileDisplay;
    local: boolean;
    style: string;
  }

  const { tile, local, style }: Props = $props();

  const person = $derived(PEOPLE[tile.person]);
</script>

<div
  class="group relative aspect-video overflow-hidden"
  {style}
  data-speaking={tile.speaking > 0 || undefined}
  data-demo={TARGETS.callTile(tile.person)}
>
  <div
    class="@container absolute inset-0 flex items-center justify-center overflow-hidden rounded-xl border border-border/70 bg-muted/50"
  >
    <span class="flex size-14 shrink-0 @xs:size-16 @md:size-24 [&>*]:!size-full">
      <Avatar {person} size={96} />
    </span>

    <div
      class="pointer-events-none absolute inset-0 rounded-xl border border-brand-600 dark:border-brand-300"
      style:opacity={clamp01(tile.speaking)}
    ></div>

    <div
      class="absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1 rounded-full bg-background/70 px-2 py-0.5 text-[11px] font-medium text-foreground backdrop-blur-md"
    >
      {#if tile.muted}
        <CallGlyph id="mic-off" size={12} class="size-3" />
      {/if}

      <span class="truncate">{person.name}</span>

      {#if local}
        <span class="shrink-0 text-muted-foreground">{CALL_COPY.you}</span>
      {/if}
    </div>
  </div>
</div>
