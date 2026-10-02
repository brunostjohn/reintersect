<script lang="ts">
  import type { LimitScheduleDraft } from "./limitSchedule";
  import type { ConnectedProviderRecord } from "./providerRow";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, Switch, useInterval } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { Array, Duration, Option } from "effect";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { browserTimeZone } from "$lib/utils/browserTimeZone";
  import LimitScheduleControls from "./LimitScheduleControls.svelte";
  import LimitScheduleStatusList from "./LimitScheduleStatusList.svelte";
  import { eligibleProviders, scheduleDraft } from "./limitSchedule";
  import { groupByProvider, toProviderRow } from "./providerRow";

  const providersQuery = useZeroQuery(() => queries.ai.modelProviders({}));
  const scheduleQuery = useZeroQuery(() => queries.ai.limitSchedule({}));
  const setLimitSchedule = useZeroMutation(() => ({
    mutator: mutators.ai.setLimitSchedule,
    errorMessage: m.settings_agents_overview_save_setting_failed(),
  }));

  const id = $props.id();
  const timeZone = browserTimeZone();

  const rows = $derived(
    ((providersQuery.current ?? []) as ConnectedProviderRecord[]).map(toProviderRow),
  );
  const eligible = $derived(eligibleProviders(rows));
  const draft = $derived(
    timeZone === undefined
      ? undefined
      : scheduleDraft({
          schedule: Option.fromNullable(scheduleQuery.current),
          eligible,
          browserTimeZone: timeZone,
        }),
  );
  const visible = $derived(
    !(providersQuery.loading || scheduleQuery.loading) && Array.isNonEmptyReadonlyArray(eligible),
  );
  const selectedAccounts = $derived(
    Array.flatMap(groupByProvider(rows), (group) =>
      draft?.providers.includes(group.provider) ? group.accounts : [],
    ),
  );

  let now = $state(new Date());

  useInterval(() => ({
    time: Duration.minutes(1),
    autoStart: true,
    execute: () => (now = new Date()),
  }));

  const save = (next: LimitScheduleDraft) => void setLimitSchedule.mutate(next);
</script>

{#if visible && draft}
  <section class="mt-8 space-y-2" aria-labelledby="{id}-heading">
    <h2 id="{id}-heading" class="text-sm font-medium text-muted-foreground">
      {m.settings_agents_limits_heading()}
    </h2>
    <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
      {#if scheduleQuery.error}
        <div
          class="flex items-center gap-3 px-4 py-4 sm:px-5"
          role="alert"
          data-testid="limit-schedule-error"
        >
          <TriangleAlert class="size-4 shrink-0 text-destructive" aria-hidden="true" />
          <p class="min-w-0 flex-1 text-sm">{m.settings_agents_limits_load_failed()}</p>
          <Button
            variant="outline"
            size="sm"
            class="shrink-0"
            onclick={() => scheduleQuery.refetch()}
          >
            <RotateCcw class="size-3.5" />
            {m.common_actions_retry()}
          </Button>
        </div>
      {:else}
        <div class="flex items-center gap-4 px-4 py-4 sm:px-5">
          <label for="{id}-enabled" class="min-w-0 flex-1 cursor-pointer select-none">
            <span id="{id}-label" class="block text-sm font-medium">
              {m.settings_agents_limits_label()}
            </span>
            <span id="{id}-description" class="mt-px block text-[13px] text-muted-foreground">
              {m.settings_agents_limits_description()}
            </span>
          </label>
          <Switch
            id="{id}-enabled"
            class="shrink-0"
            aria-labelledby="{id}-label"
            aria-describedby="{id}-description"
            bind:checked={() => draft.enabled, (enabled) => save({ ...draft, enabled })}
          />
        </div>

        {#if draft.enabled}
          <LimitScheduleControls {draft} {eligible} onChange={save} />
          <LimitScheduleStatusList rows={selectedAccounts} {now} />
        {/if}
      {/if}
    </div>
  </section>
{/if}
