<script lang="ts">
  import type { CalendarDate } from "@internationalized/date";
  import type { MoveCallArgs } from "$lib/components/calls/postCallsState.svelte";
  import { today } from "@internationalized/date";
  import { m } from "@reintersect/copy/messages";
  import { Button, ResponsiveDialog, useIsPhone } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import ScheduleCallWhen from "$lib/components/calls/ScheduleCallWhen.svelte";
  import {
    DEFAULT_CALL_DURATION_MINUTES,
    SCHEDULE_CALL_ERRORS,
    scheduledStartFields,
    scheduledStartMs,
    validateScheduleCall,
  } from "$lib/components/calls/scheduleCallForm";

  interface Props {
    open: boolean;
    callId: string;
    scheduledFor: number;
    durationMinutes: number | null;
    onSave: (args: MoveCallArgs) => void;
  }

  let {
    open = $bindable(),
    callId,
    scheduledFor,
    durationMinutes: currentDuration,
    onSave,
  }: Props = $props();

  const callNoun = useCallNoun();

  const isPhone = useIsPhone();

  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const zoneName =
    new Intl.DateTimeFormat(undefined, { timeZoneName: "longGeneric" })
      .formatToParts(Date.now())
      .find(({ type }) => type === "timeZoneName")?.value ?? timeZone;
  const minDate = today(timeZone);
  const initial = untrack(() => ({
    ...scheduledStartFields(scheduledFor, timeZone),
    durationMinutes: currentDuration ?? DEFAULT_CALL_DURATION_MINUTES,
  }));

  let date = $state<CalendarDate | undefined>(initial.date);
  let time = $state<string | undefined>(initial.time);
  let durationMinutes = $state(initial.durationMinutes);
  let attempted = $state(false);

  const reason = $derived(
    attempted
      ? validateScheduleCall({ date, time, timeZone, inviteEmailCount: 0, nowMs: Date.now() })
      : undefined,
  );
  const whenError = $derived(reason === undefined ? undefined : SCHEDULE_CALL_ERRORS[reason]);

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    attempted = true;

    if (date === undefined || time === undefined) return;
    if (validateScheduleCall({ date, time, timeZone, inviteEmailCount: 0, nowMs: Date.now() }))
      return;

    const nextStart = scheduledStartMs({ date, time, timeZone });
    const durationChanged = durationMinutes !== initial.durationMinutes;

    if (nextStart !== scheduledFor || durationChanged)
      onSave({
        callId,
        scheduledFor: nextStart,
        durationMinutes: durationChanged ? durationMinutes : undefined,
        timeZone,
      });

    open = false;
  };
</script>

<ResponsiveDialog.Root bind:open drawerRepositionInputs={false}>
  <ResponsiveDialog.Content class="gap-0 p-0 sm:max-w-[34rem] sm:rounded-xl">
    <form class="flex flex-col" onsubmit={submit}>
      <ResponsiveDialog.Header class="space-y-1.5 p-5 pb-4 text-left" dialogClass="pr-12">
        <ResponsiveDialog.Title class="text-base">
          {m.calls_move_title({ noun: callNoun() })}
        </ResponsiveDialog.Title>
        <ResponsiveDialog.Description class="text-sm">
          {m.calls_move_description()}
        </ResponsiveDialog.Description>
      </ResponsiveDialog.Header>

      <div class="flex flex-col gap-1.5 px-5">
        <ScheduleCallWhen
          bind:date
          bind:time
          bind:durationMinutes
          {minDate}
          {timeZone}
          invalid={whenError !== undefined}
        />
        {#if whenError}
          <p class="text-xs text-destructive" role="alert">{whenError}</p>
        {/if}
      </div>

      <ResponsiveDialog.Footer
        class="items-center gap-2 p-5 pt-4 sm:justify-between"
        drawerClass="items-start pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        <p class="text-xs text-muted-foreground">
          {m.calls_schedule_time_zone_note({ zone: zoneName })}
        </p>
        <div class="flex items-center gap-2">
          {#if !isPhone.current}
            <Button variant="ghost" onclick={() => (open = false)}>
              {m.common_actions_cancel()}
            </Button>
          {/if}
          <Button
            type="submit"
            class="min-h-11 bg-brand-600 text-white hover:bg-brand-700 sm:min-h-10"
          >
            {m.calls_move_submit()}
          </Button>
        </div>
      </ResponsiveDialog.Footer>
    </form>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
