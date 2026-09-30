<script lang="ts">
  import type { AccountMeter } from "./accountUsage";
  import { m } from "@reintersect/copy/messages";
  import { cn, Progress } from "@reintersect/ui";
  import { meterLabel, meterResetsIn, meterToneClasses } from "./meterPresentation";

  interface Props {
    meter: AccountMeter;
    now: Date;
  }

  const { meter, now }: Props = $props();

  const labelId = $props.id();

  const label = $derived(meterLabel(meter));
  const resetsIn = $derived(meterResetsIn(meter, now));
  const tone = $derived(meterToneClasses(meter.tone));
</script>

<div class="min-w-0" data-testid="usage-meter" data-tone={meter.tone}>
  <div class="flex items-baseline justify-between gap-3 text-xs leading-4">
    <span class="min-w-0 truncate text-muted-foreground">
      <span id={labelId} class="font-medium">{label}</span>
      {#if resetsIn}
        <span aria-hidden="true">·</span>
        {m.settings_agents_usage_resets({ resetsIn })}
      {/if}
    </span>
    <span class={cn("shrink-0 font-medium tabular-nums", tone.figure)}>
      {m.settings_agents_usage_percent({ percent: meter.percent })}
    </span>
  </div>
  <Progress
    value={meter.percent}
    max={100}
    aria-labelledby={labelId}
    class={cn("mt-1.5 h-1 bg-muted", tone.bar)}
  />
</div>
