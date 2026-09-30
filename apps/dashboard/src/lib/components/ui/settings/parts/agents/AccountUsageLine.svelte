<script lang="ts">
  import type { AccountMeter } from "./accountUsage";
  import { m } from "@reintersect/copy/messages";
  import { cn, Tooltip } from "@reintersect/ui";
  import { meterKey } from "./accountUsage";
  import { meterLabel, meterResets, meterToneClasses } from "./meterPresentation";

  interface Props {
    meters: readonly AccountMeter[];
    now: Date;
    updated: string | null;
    accessibleName: string;
  }

  const { meters, now, updated, accessibleName }: Props = $props();
</script>

<div class="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-xs leading-4">
  {#if meters.length > 0}
    <Tooltip.Root>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <!-- biome-ignore lint/a11y/useSemanticElements: a fieldset implies a form control group; this groups read-only usage figures -->
          <span
            {...props}
            role="group"
            aria-label={m.settings_agents_account_usage_label({ account: accessibleName })}
            class="-m-1 inline-flex max-w-full flex-wrap gap-x-1.5 gap-y-0.5 rounded-md p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            data-testid="account-usage"
          >
            {#each meters as meter, index (meterKey(meter))}
              {@const resets = meterResets(meter, now)}
              <span
                class="inline-flex items-baseline gap-1 whitespace-nowrap"
                data-testid="account-usage-figure"
                data-tone={meter.tone}
              >
                {#if index > 0}
                  <span class="mr-0.5 text-muted-foreground" aria-hidden="true">·</span>
                {/if}
                <span class="text-muted-foreground">{meterLabel(meter)}</span>
                <span class={cn("font-medium tabular-nums", meterToneClasses(meter.tone).figure)}>
                  {m.settings_agents_usage_percent({ percent: meter.percent })}
                </span>
                {#if resets}
                  <span class="sr-only">{resets}</span>
                {/if}
              </span>
            {/each}
          </span>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content class="text-xs">
        {#each meters as meter (meterKey(meter))}
          {@const resets = meterResets(meter, now)}
          <span class="block">
            <span class="font-medium">{meterLabel(meter)}</span>
            {#if resets}
              <span aria-hidden="true">·</span>
              {resets}
            {/if}
          </span>
        {/each}
      </Tooltip.Content>
    </Tooltip.Root>
  {/if}

  {#if updated}
    <span class="inline-flex items-baseline gap-1 whitespace-nowrap text-muted-foreground">
      {#if meters.length > 0}
        <span class="mr-0.5" aria-hidden="true">·</span>
      {/if}
      {updated}
    </span>
  {/if}
</div>
