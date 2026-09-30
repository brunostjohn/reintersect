<script lang="ts">
  import { cn, Shimmer } from "@reintersect/ui";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";
  import { formatElapsed } from "$lib/components/calls/stage/callTime";
  import { PILL_SURFACE } from "$lib/components/calls/stage/controlStyles";

  interface Props {
    label: string;
    sinceMs: number | null;
    busy?: boolean;
    class?: string;
  }

  const { label, sinceMs, busy = false, class: className }: Props = $props();

  let nowMs = $state(Date.now());

  $effect(() => {
    if (sinceMs === null) return;

    const timer = setInterval(() => (nowMs = Date.now()), 1000);

    return () => clearInterval(timer);
  });

  const elapsed = $derived(sinceMs === null ? null : formatElapsed(nowMs - sinceMs));
</script>

<div
  role="status"
  aria-live="polite"
  class={cn(
    "flex h-12 items-center justify-center gap-3 rounded-full px-5 text-sm font-medium",
    PILL_SURFACE,
    className,
  )}
>
  {#if busy}
    <span class="flex items-center gap-2 whitespace-nowrap">
      <span class="flex size-5 shrink-0 items-center justify-center">
        <CallSpinner class="text-muted-foreground" />
      </span>
      {label}
    </span>
  {:else}
    <Shimmer as="span" class="whitespace-nowrap">{label}</Shimmer>
  {/if}

  {#if elapsed !== null}
    <span class="shrink-0 text-muted-foreground tabular-nums" aria-hidden="true">{elapsed}</span>
  {/if}
</div>
