<script lang="ts" generics="T">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui/utils";
  import {
    FACE_STACK_OVERFLOW_MAX,
    FACE_STACK_STYLE,
    type FaceStackSize,
    faceMask,
  } from "./faceMask";

  interface Props {
    faces: ReadonlyArray<T>;
    key: (face: T) => string;
    face: Snippet<[T]>;
    size?: FaceStackSize;
    overflow?: number;
    class?: string;
  }

  const { faces, key, face, size = "xs", overflow = 0, class: className }: Props = $props();

  const style = $derived(FACE_STACK_STYLE[size]);
  const counted = $derived(overflow > 0);
  const countLabel = $derived(Math.min(overflow, FACE_STACK_OVERFLOW_MAX));
</script>

<span class={cn("isolate flex shrink-0 items-center", className)} data-face-stack={size}>
  {#each faces as item, index (key(item))}
    <span
      class={["relative flex shrink-0", style.faceClass, index > 0 && style.stepClass]}
      style:z-index={index + 1}
    >
      <span
        class="flex size-full [&>*]:ring-0"
        style:mask-image={faceMask({ size, covered: counted || index < faces.length - 1 })}
        style:mask-composite="intersect"
      >
        {@render face(item)}
      </span>
    </span>
  {/each}

  {#if counted}
    <span
      aria-hidden="true"
      class={["relative flex shrink-0", style.faceClass, faces.length > 0 && style.stepClass]}
      style:z-index={faces.length + 1}
      data-face-stack-overflow=""
    >
      <span
        class={[
          "flex size-full items-center justify-center rounded-full bg-foreground/10 font-medium leading-none tabular-nums text-muted-foreground",
          countLabel > 9 ? style.wideCountClass : style.countClass,
        ]}
      >
        +{countLabel}
      </span>
    </span>
  {/if}
</span>
