<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { LimitScheduleDraft } from "./limitSchedule";
  import { m } from "@reintersect/copy/messages";
  import { sendMinuteOfDay } from "@reintersect/effect/clientUtils";
  import { Checkbox, Select, ToggleGroup } from "@reintersect/ui";
  import { Array, Order } from "effect";
  import { minuteLabel, RESET_TIME_OPTIONS, WEEKDAY_ORDER, weekdayLabel } from "./limitSchedule";
  import ProviderIcon from "./ProviderIcon.svelte";
  import { providerDisplayName } from "./providerRow";

  interface Props {
    draft: LimitScheduleDraft;
    eligible: readonly ModelProvider[];
    onChange: (draft: LimitScheduleDraft) => void;
  }

  const { draft, eligible, onChange }: Props = $props();

  const id = $props.id();

  const ROW =
    "flex flex-col gap-3 border-t border-border/70 px-4 py-4 sm:flex-row sm:items-center sm:gap-4 sm:px-5";

  const send = $derived(sendMinuteOfDay(draft.resetMinute));
  const sendLine = $derived(
    send.dayBefore
      ? m.settings_agents_limits_sends_at_day_before({ time: minuteLabel(send.minute) })
      : m.settings_agents_limits_sends_at({ time: minuteLabel(send.minute) }),
  );
  const weekdayValues = $derived(Array.map(draft.weekdays, String));

  const pickReset = (value: string) => {
    const resetMinute = Number(value);

    if (resetMinute === draft.resetMinute) return;

    onChange({ ...draft, resetMinute });
  };

  const pickWeekdays = (values: string[]) => {
    if (!Array.isNonEmptyReadonlyArray(values)) return;

    onChange({ ...draft, weekdays: Array.sort(Array.map(values, Number), Order.number) });
  };

  const toggleProvider = (provider: ModelProvider, checked: boolean) => {
    const providers = Array.filter(eligible, (option) =>
      option === provider ? checked : draft.providers.includes(option),
    );

    if (!Array.isNonEmptyReadonlyArray(providers)) return;

    onChange({ ...draft, providers });
  };
</script>

<div class={ROW}>
  <div class="min-w-0 sm:flex-1">
    <label for="{id}-reset" class="block text-sm font-medium">
      {m.settings_agents_limits_reset_label()}
    </label>
    <p id="{id}-send" class="mt-px text-[13px] text-muted-foreground">{sendLine}</p>
  </div>
  <Select.Root type="single" bind:value={() => String(draft.resetMinute), pickReset}>
    <Select.Trigger
      id="{id}-reset"
      aria-describedby="{id}-send"
      class="h-9 w-full gap-2 border-0 bg-secondary px-2.5 py-0 text-[13px] font-medium tabular-nums text-secondary-foreground shadow-none transition-colors hover:bg-secondary/80 focus:ring-2 focus:ring-ring focus:ring-offset-0 sm:w-auto sm:min-w-28"
    >
      {minuteLabel(draft.resetMinute)}
    </Select.Trigger>
    <Select.Content class="max-h-72 min-w-32">
      {#each RESET_TIME_OPTIONS as minute (minute)}
        <Select.Item value={String(minute)} label={minuteLabel(minute)} class="tabular-nums">
          {minuteLabel(minute)}
        </Select.Item>
      {/each}
    </Select.Content>
  </Select.Root>
</div>

<div class={ROW}>
  <span id="{id}-days" class="text-sm font-medium sm:flex-1">
    {m.settings_agents_limits_days_label()}
  </span>
  <ToggleGroup.Root
    type="multiple"
    bind:value={() => weekdayValues, pickWeekdays}
    aria-labelledby="{id}-days"
    class="flex-wrap justify-start gap-1"
  >
    {#each WEEKDAY_ORDER as weekday (weekday)}
      <ToggleGroup.Item
        value={String(weekday)}
        aria-label={weekdayLabel(weekday, "long")}
        class="size-9 min-w-9 rounded-full px-0 text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:hover:bg-primary/90 data-[state=on]:hover:text-primary-foreground"
      >
        {weekdayLabel(weekday, "narrow")}
      </ToggleGroup.Item>
    {/each}
  </ToggleGroup.Root>
</div>

{#if eligible.length > 1}
  <div class={ROW}>
    <span id="{id}-providers" class="text-sm font-medium sm:flex-1">
      {m.settings_agents_limits_providers_label()}
    </span>
    <fieldset
      aria-labelledby="{id}-providers"
      class="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2"
    >
      {#each eligible as provider (provider)}
        <span class="flex items-center gap-2">
          <Checkbox
            id="{id}-{provider}"
            bind:checked={
              () => draft.providers.includes(provider),
              (checked) => toggleProvider(provider, checked)
            }
          />
          <label
            for="{id}-{provider}"
            class="flex cursor-pointer select-none items-center gap-1.5 text-sm"
          >
            <span class="flex" aria-hidden="true"><ProviderIcon {provider} /></span>
            {providerDisplayName(provider)}
          </label>
        </span>
      {/each}
    </fieldset>
  </div>
{/if}
