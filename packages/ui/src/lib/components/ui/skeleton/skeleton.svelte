<script lang="ts">
  import type { WithElementRef, WithoutChildren } from "bits-ui";
  import type { HTMLAttributes } from "svelte/elements";
  import { getContext } from "svelte";
  import { syncShimmerPhase } from "#lib/attachments.js";
  import { useSkeleton } from "#lib/hooks/useSkeleton.svelte.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    group,
    tag = "div",
    ...restProps
  }: WithoutChildren<WithElementRef<HTMLAttributes<HTMLElement>>> & {
    group?: string;
    tag?: "div" | "span";
  } = $props();

  const _group = $derived(group ?? getContext<string | undefined>("skeletonGroup") ?? "default");
  const skeleton = useSkeleton(() => ({ group: _group }));
</script>

<svelte:element
  this={tag}
  bind:this={ref}
  class={cn(
    "rounded-md bg-muted shimmer-block",
    skeleton.showSkeleton ? "opacity-100" : "pointer-events-none opacity-0",
    className,
  )}
  aria-hidden={!skeleton.showSkeleton}
  data-shimmer-paused={skeleton.showSkeleton ? undefined : ""}
  {...restProps}
  {@attach syncShimmerPhase}
></svelte:element>
