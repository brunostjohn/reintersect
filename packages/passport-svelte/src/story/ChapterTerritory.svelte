<script lang="ts">
  import type { PassportScene, PassportVoice } from "#types.ts";
  import { Array, Option } from "effect";
  import ChapterNumeral from "./ChapterNumeral.svelte";
  import { barScale, riseAt } from "./numeral";
  import { territoryAppearMs } from "./timing";

  interface Props {
    scene: PassportScene;
    ids: readonly number[];
    elapsedMs: number;
    reducedMotion: boolean;
    voice: PassportVoice;
  }

  const { scene, ids, elapsedMs, reducedMotion, voice }: Props = $props();

  const rows = $derived(
    Array.filterMap(ids, (id) =>
      Option.all({
        territory: Array.findFirst(scene.territories, (entry) => entry.id === id),
        world: Array.findFirst(scene.world.territories, (entry) => entry.id === id),
      }),
    ),
  );
  const yours = $derived(Array.reduce(rows, 0, (sum, row) => sum + row.world.mine));
</script>

<h2
  class="text-balance text-[clamp(26px,2.6cqw,38px)] font-[650] leading-[1.08] tracking-[-0.025em]"
>
  {voice.territoryTitle}
</h2>

<ChapterNumeral value={yours} label={voice.territoryNumeral} {elapsedMs} {reducedMotion} />

<div class="grid gap-2.5 @[720px]:gap-[18px]">
  {#each rows as { territory, world }, rank (territory.id)}
    {@const rise = riseAt({ atMs: territoryAppearMs(rank), elapsedMs, reducedMotion })}
    {@const fill = barScale({
      share: world.mine / Math.max(1, world.total),
      elapsedMs,
      reducedMotion,
    })}
    <div
      class="grid gap-[7px]"
      style:opacity={rise.opacity}
      style:transform="translateY({rise.offsetPx}px)"
    >
      <div class="flex items-baseline justify-between gap-3">
        {#if territory.name.length > 0}
          <span class="min-w-0 truncate text-base font-semibold">{territory.name}</span>
        {/if}
        <span
          class="shrink-0 font-[family-name:var(--passport-mono)] text-[11px] font-medium uppercase leading-[1.35] tracking-[0.05em] text-[color:var(--passport-secondary)] tabular-nums"
        >
          {voice.countLine({ count: world.mine, total: world.total })}
        </span>
      </div>
      <div
        class="h-1.5 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--passport-fg)_10%,transparent)]"
      >
        <span
          class="block h-full origin-left rounded-[inherit] bg-[color:var(--passport-yours)]"
          style:transform="scaleX({fill})"
        ></span>
      </div>
    </div>
  {/each}
</div>
