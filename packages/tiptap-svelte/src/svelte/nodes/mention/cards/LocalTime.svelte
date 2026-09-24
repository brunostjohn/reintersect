<script lang="ts">
  import Clock from "@lucide/svelte/icons/clock";
  import { cn } from "@reintersect/ui";
  import { Option } from "effect";
  import { formatLocalTime } from "./localTime";
  import { ensureMinuteClock, minuteClock } from "./minuteClock.svelte";

  interface Props {
    timeZone: string | null | undefined;
    class?: string;
  }

  const { timeZone, class: className }: Props = $props();

  const now = $derived(minuteClock.now);
  const label = $derived(
    timeZone == null ? null : Option.getOrNull(formatLocalTime({ date: now, timeZone })),
  );

  $effect(() => {
    ensureMinuteClock();
  });
</script>

{#if label}
  <time
    datetime={now.toISOString()}
    title="Local time"
    class={cn("flex w-fit select-none items-center gap-1 whitespace-nowrap tabular-nums", className)}
  >
    <Clock class="size-3 shrink-0" aria-hidden="true" />
    {label}
  </time>
{/if}
