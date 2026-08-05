<script lang="ts">
  import type { WithElementRef, WithoutChildren } from "bits-ui";
  import type { HTMLAttributes } from "svelte/elements";
  import { getContext } from "svelte";
  import { useSkeleton } from "#lib/hooks/useSkeleton.svelte.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    group,
    ...restProps
  }: WithoutChildren<WithElementRef<HTMLAttributes<HTMLDivElement>>> & {
    group?: string;
  } = $props();

  const _group = $derived(group ?? getContext<string | undefined>("skeletonGroup") ?? "default");
  const skeleton = useSkeleton(() => ({ group: _group }));
</script>

<div
  bind:this={ref}
  class={cn(
    "rounded-md bg-muted animate-pulse",
    skeleton.showSkeleton ? "opacity-100" : "pointer-events-none opacity-0",
    className,
  )}
  aria-hidden={!skeleton.showSkeleton}
  {...restProps}
></div>
