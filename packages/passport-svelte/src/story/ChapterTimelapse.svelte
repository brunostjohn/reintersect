<script lang="ts">
  import type { PassportVoice, SceneReadout } from "#types.ts";
  import { m } from "@reintersect/copy/messages";
  import { formatMonthYear, formatNumeral, formatWeekDate } from "#model/format.ts";
  import ReadoutStrip from "./ReadoutStrip.svelte";

  interface Props {
    sinceMs: number;
    readout: SceneReadout;
    weekStartMs: number;
    voice: PassportVoice;
  }

  const { sinceMs, readout, weekStartMs, voice }: Props = $props();

  const trio = $derived([
    {
      key: "circles",
      count: readout.circles,
      label: m.passport_trio_circles({ count: readout.circles }),
    },
    {
      key: "people",
      count: readout.people,
      label: m.passport_trio_people({ count: readout.people }),
    },
    {
      key: "things",
      count: readout.things,
      label: m.passport_trio_things({ count: readout.things }),
    },
  ]);
</script>

<ReadoutStrip>
  <span>{m.passport_readout_since({ date: formatMonthYear(sinceMs) })}</span>
</ReadoutStrip>

<h2
  class="text-balance text-[clamp(26px,2.6cqw,38px)] font-[650] leading-[1.08] tracking-[-0.025em]"
>
  {voice.timelapseTitle}
</h2>

<div class="grid grid-cols-[repeat(3,auto)] justify-start gap-x-7">
  {#each trio as item (item.key)}
    <div class="min-w-0">
      <p
        class="text-[clamp(36px,3.6cqw,52px)] font-bold leading-[0.95] tracking-[-0.035em] tabular-nums"
      >
        {formatNumeral(item.count)}
      </p>
      <p class="mt-1.5 text-sm leading-[1.35] text-[color:var(--passport-secondary)]">
        {item.label}
      </p>
    </div>
  {/each}
</div>

<ReadoutStrip muted>
  <span>{m.passport_readout_week({ date: formatWeekDate(weekStartMs) })}</span>
</ReadoutStrip>
