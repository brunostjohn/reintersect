<script lang="ts" generics="TFace">
  import type { Snippet } from "svelte";
  import type { FaceStackFace, FaceStackSize } from "./types";
  import { Array } from "effect";

  interface Props {
    faces: ReadonlyArray<TFace>;
    keyOf: (face: TFace) => string;
    size: FaceStackSize;
    limit?: number;
    showOverflow?: boolean;
    face: Snippet<[TFace, FaceStackFace]>;
  }

  const { faces, keyOf, size, limit, showOverflow = false, face }: Props = $props();

  const SHAPES = {
    xs: {
      slot: "size-[18px]",
      overlap: "-ml-[7px]",
      cut: "face-cut-xs",
      chip: "-ml-1.5 size-4 text-[8px]",
      face: { class: "size-4", sizes: "16px" },
    },
    sm: {
      slot: "size-5",
      overlap: "-ml-2",
      cut: "face-cut-sm",
      chip: "-ml-[7px] size-[18px] text-[9px]",
      face: { class: "size-[18px]", sizes: "18px" },
    },
    md: {
      slot: "size-6",
      overlap: "-ml-[9px]",
      cut: "face-cut-md",
      chip: "-ml-2 size-[22px] text-[10px]",
      face: { class: "size-[22px]", sizes: "22px" },
    },
  } as const;

  const shape = $derived(SHAPES[size]);
  const visible = $derived(Array.take(faces, limit ?? faces.length));
  const overflow = $derived(showOverflow ? Math.max(0, faces.length - visible.length) : 0);
</script>

<span class="-m-px flex shrink-0 items-center" aria-hidden="true" data-face-stack="">
  {#each visible as item, index (keyOf(item))}
    <span
      class={[
        "relative isolate flex shrink-0 p-px",
        shape.slot,
        index > 0 && shape.overlap,
        (index < visible.length - 1 || overflow > 0) && shape.cut,
      ]}
      data-face-slot=""
    >
      {@render face(item, shape.face)}
    </span>
  {/each}
  {#if overflow > 0}
    <span
      class={[
        "relative isolate flex shrink-0 items-center justify-center rounded-full bg-muted font-semibold tabular-nums text-muted-foreground",
        shape.chip,
      ]}
      data-face-overflow=""
    >
      +{overflow}
    </span>
  {/if}
</span>

<style>
  .face-cut-xs {
    mask-image: radial-gradient(circle at 20px 50%, transparent 9.75px, #000 10.25px);
  }

  .face-cut-sm {
    mask-image: radial-gradient(circle at 22px 50%, transparent 10.75px, #000 11.25px);
  }

  .face-cut-md {
    mask-image: radial-gradient(circle at 27px 50%, transparent 12.75px, #000 13.25px);
  }
</style>
