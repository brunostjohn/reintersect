<script lang="ts">
  import type { ProviderPool } from "./providerSummary";
  import { m } from "@reintersect/copy/messages";
  import { cn, Progress } from "@reintersect/ui";
  import { formatLimitedUntil, meterKey } from "./accountUsage";
  import { meterLabel, meterToneClasses } from "./meterPresentation";

  interface Props {
    pool: ProviderPool;
    now: Date;
  }

  const { pool, now }: Props = $props();
</script>

<div
  class="flex flex-wrap items-baseline gap-x-5 gap-y-1.5 text-xs leading-4"
  data-testid="provider-average"
>
  {#if pool.meters.length > 0}
    <div class="flex min-w-0 items-baseline gap-x-3">
      <span class="shrink-0 font-medium text-muted-foreground" aria-hidden="true">
        {m.settings_agents_provider_average()}
      </span>
      <ul
        class="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1.5"
        aria-label={m.settings_agents_provider_average_label()}
      >
        {#each pool.meters as meter (meterKey(meter))}
          {@const tone = meterToneClasses(meter.tone)}
          <li
            class="inline-flex items-baseline gap-2 whitespace-nowrap"
            data-testid="average-meter"
            data-tone={meter.tone}
          >
            <span class="text-muted-foreground">{meterLabel(meter)}</span>
            <Progress
              value={meter.percent}
              max={100}
              aria-hidden="true"
              class={cn("h-1 w-10 self-center bg-muted sm:w-14", tone.bar)}
            />
            <span class={cn("font-medium tabular-nums", tone.figure)}>
              {m.settings_agents_usage_percent({ percent: meter.percent })}
            </span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  {#if pool.soonestReset}
    <span class="whitespace-nowrap tabular-nums text-muted-foreground">
      {m.settings_agents_provider_soonest_reset({ time: formatLimitedUntil(pool.soonestReset, now) })}
    </span>
  {/if}
</div>
