<script lang="ts">
  import type { Snippet } from "svelte";
  import type { RecapListView } from "./types";
  import { overflowFade } from "@reintersect/ui/overflowFade";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    kind: RecapListView;
    element?: HTMLDivElement;
    class?: string;
    children: Snippet;
  }

  let { kind, element = $bindable(), class: className, children }: Props = $props();
</script>

<div
  bind:this={element}
  data-recap-scroller={kind}
  class={cn(
    "overflow-fade min-h-0 flex-auto overflow-y-auto overflow-x-hidden overscroll-contain",
    className,
  )}
  {@attach overflowFade}
>
  {@render children()}
</div>
