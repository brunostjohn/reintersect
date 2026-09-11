<script lang="ts">
  import type { DemoPerson } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import leo80 from "$lib/assets/demo/leo-park-80.webp?no-inline";
  import leo160 from "$lib/assets/demo/leo-park-160.webp?no-inline";
  import leo256 from "$lib/assets/demo/leo-park-256.webp?no-inline";
  import maya80 from "$lib/assets/demo/maya-chen-80.webp?no-inline";
  import maya160 from "$lib/assets/demo/maya-chen-160.webp?no-inline";
  import maya256 from "$lib/assets/demo/maya-chen-256.webp?no-inline";
  import sam80 from "$lib/assets/demo/sam-rivera-80.webp?no-inline";
  import sam160 from "$lib/assets/demo/sam-rivera-160.webp?no-inline";
  import sam256 from "$lib/assets/demo/sam-rivera-256.webp?no-inline";
  import { LEO, MAYA } from "./fixtures";

  interface Props {
    person: DemoPerson;
    class?: string;
  }

  const { person, class: className }: Props = $props();

  const PORTRAITS: Record<string, readonly [string, string, string]> = {
    [MAYA.id]: [maya80, maya160, maya256],
    [LEO.id]: [leo80, leo160, leo256],
  };
  const SAM_PORTRAIT = [sam80, sam160, sam256] as const;

  const portrait = $derived(PORTRAITS[person.id] ?? SAM_PORTRAIT);
</script>

<span
  class={cn(
    "person-avatar relative flex shrink-0 select-none overflow-hidden rounded-full ring-1 ring-black/10 dark:ring-white/15",
    className,
  )}
  style:--portrait-1x={`url("${portrait[0]}")`}
  style:--portrait-2x={`url("${portrait[1]}")`}
  style:--portrait-3x={`url("${portrait[2]}")`}
  aria-hidden="true"
></span>

<style>
  .person-avatar {
    background-image: image-set(
      var(--portrait-1x) 1x,
      var(--portrait-2x) 2x,
      var(--portrait-3x) 3x
    );
    background-position: center;
    background-size: cover;
  }
  @supports not (background-image: image-set(url("") 1x)) {
    .person-avatar {
      background-image: var(--portrait-1x);
    }
  }
</style>
