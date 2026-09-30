<script lang="ts">
  import type { RecapOffRecordGap } from "./types";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import { formatCallTimestamp } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    gap: RecapOffRecordGap;
  }

  const { gap }: Props = $props();

  const from = $derived(formatCallTimestamp(gap.startMs));
</script>

<p class="gap">
  <EyeOff class="size-3.5 shrink-0" aria-hidden="true" />
  <span class="tabular-nums">
    {gap.endMs === null
      ? m.calls_recap_off_record_gap_open({ from })
      : m.calls_recap_off_record_gap({ from, to: formatCallTimestamp(gap.endMs) })}
  </span>
</p>

<style lang="postcss">
  .gap {
    @apply my-2 flex items-center gap-2 px-2 text-[12px] leading-5;
    color: hsl(var(--muted-foreground));
  }
</style>
