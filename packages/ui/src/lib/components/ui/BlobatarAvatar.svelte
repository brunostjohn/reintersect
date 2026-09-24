<script lang="ts">
  import type { Animate } from "blobatar";
  import type { HTMLAttributes } from "svelte/elements";
  import { Blobatar } from "@blobatar/svelte";
  import { blobatarPalette } from "#lib/components/ui/blobatarPalette.js";
  import { Skeleton } from "#lib/components/ui/skeleton/index.js";
  import { cn } from "#lib/utils.js";
  import "blobatar/motion.css";

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    id: string;
    name?: string;
    loading?: boolean;
    animate?: Animate;
  }

  const { id, name, loading = false, animate, class: className, ...rest }: Props = $props();

  const palette = $derived(blobatarPalette(id));

  const FILL_WRAPPER = "width:100%;height:100%";
</script>

<div class={cn("relative flex size-10 shrink-0 overflow-hidden rounded-full", className)} {...rest}>
  {#if loading}
    <Skeleton class="size-full" />
  {:else if animate}
    <Blobatar name={id} {palette} title={name} {animate} class="size-full" style={FILL_WRAPPER} />
  {:else}
    <Blobatar name={id} {palette} title={name} class="size-full" style={FILL_WRAPPER} />
  {/if}
</div>
