<script lang="ts">
  import type { RecapCardFace } from "./types";
  import OgFace from "./OgFace.svelte";

  const CUT_RATIO = 0.08;

  const OVERLAP_RATIO = 0.18;

  interface Props {
    faces: readonly RecapCardFace[];
    size: number;
  }

  const { faces, size }: Props = $props();

  const cut = $derived(Math.round(size * CUT_RATIO));
  const disc = $derived(size + cut * 2);
  const step = $derived(-Math.round(size * OVERLAP_RATIO) - cut * 2);
</script>

<div style="display: flex; flex-shrink: 0; align-items: center; margin: -{cut}px;">
  {#each faces as face, index (face.key)}
    <div
      style="display: flex; width: {disc}px; height: {disc}px; flex-shrink: 0; margin-left: {index === 0 ? 0 : step}px; align-items: center; justify-content: center; border-radius: 9999px; background-color: #09090b;"
    >
      <OgFace {face} {size} accent={false} />
    </div>
  {/each}
</div>
