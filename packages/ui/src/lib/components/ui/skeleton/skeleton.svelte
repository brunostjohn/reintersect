<script lang="ts">
  import type { WithElementRef, WithoutChildren } from "bits-ui";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "$lib/utils.js";
  import { useSkeleton } from "$lib/hooks/useSkeleton.svelte";
  import { getContext } from "svelte";

  let {
    ref = $bindable(null),
    class: className,
    group,
    ...restProps
  }: WithoutChildren<WithElementRef<HTMLAttributes<HTMLDivElement>>> & {
    group?: string;
  } = $props();

  const _group = $derived(group ?? (getContext("skeletonGroup") as string) ?? "default");
  const skeleton = useSkeleton(() => ({ group: _group }));
</script>

{#if skeleton.showSkeleton}
  <div
    bind:this={ref}
    class={cn("animate-pulse rounded-md bg-muted", className)}
    {...restProps}
  ></div>
{/if}
