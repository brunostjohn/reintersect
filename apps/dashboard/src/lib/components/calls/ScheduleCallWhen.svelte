<script lang="ts">
  import { type CalendarDate, type DateValue, toCalendarDate } from "@internationalized/date";
  import CalendarIcon from "@lucide/svelte/icons/calendar";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, Calendar, cn, Label, Popover, Select } from "@reintersect/ui";
  import { formatDurationMinutes } from "./callFormat";
  import { CALL_DURATION_OPTIONS, CALL_TIME_SLOTS, formatTimeSlot } from "./scheduleCallForm";

  interface Props {
    date: CalendarDate | undefined;
    time: string | undefined;
    durationMinutes: number;
    minDate: CalendarDate;
    timeZone: string;
    invalid?: boolean;
  }

  let {
    date = $bindable(),
    time = $bindable(),
    durationMinutes = $bindable(),
    minDate,
    timeZone,
    invalid = false,
  }: Props = $props();

  const id = $props.id();

  let dateOpen = $state(false);

  const dateLabel = $derived(
    date === undefined
      ? m.calls_schedule_date_placeholder()
      : new Intl.DateTimeFormat(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
          timeZone,
        }).format(date.toDate(timeZone)),
  );

  const timeLabel = $derived(
    time === undefined ? m.calls_schedule_time_placeholder() : formatTimeSlot(time),
  );

  const pickDate = (value: DateValue | undefined) => {
    date = value === undefined ? undefined : toCalendarDate(value);
    dateOpen = false;
  };

  const pickTime = (value: string) => {
    time = value;
  };

  const pickDuration = (value: string) => {
    durationMinutes = Number(value);
  };

  const TRIGGER_CLASS =
    "h-10 w-full justify-start gap-2 rounded-md border border-input bg-transparent px-3 text-sm font-normal";
</script>

<div class="grid grid-cols-1 gap-3 sm:grid-cols-[1.3fr_1fr_1fr]">
  <div class="flex flex-col gap-1.5">
    <Label for="{id}-date" class="text-xs font-medium text-muted-foreground">
      {m.calls_schedule_date_label()}
    </Label>
    <Popover.Root bind:open={dateOpen}>
      <Popover.Trigger
        id="{id}-date"
        aria-invalid={invalid}
        class={cn(
          buttonVariants({ variant: "ghost" }),
          TRIGGER_CLASS,
          invalid && "border-destructive",
        )}
      >
        <CalendarIcon class="size-4 text-muted-foreground" />
        {dateLabel}
      </Popover.Trigger>
      <Popover.Content class="w-auto p-0" align="start">
        <Calendar.Calendar
          type="single"
          value={date}
          minValue={minDate}
          onValueChange={pickDate}
          initialFocus
        />
      </Popover.Content>
    </Popover.Root>
  </div>

  <div class="flex flex-col gap-1.5">
    <Label for="{id}-time" class="text-xs font-medium text-muted-foreground">
      {m.calls_schedule_time_label()}
    </Label>
    <Select.Root type="single" value={time ?? ""} onValueChange={pickTime}>
      <Select.Trigger
        id="{id}-time"
        aria-invalid={invalid}
        class={cn("h-10 tabular-nums", invalid && "border-destructive")}
      >
        {timeLabel}
      </Select.Trigger>
      <Select.Content class="max-h-72">
        {#each CALL_TIME_SLOTS as slot (slot)}
          <Select.Item value={slot} label={formatTimeSlot(slot)} class="tabular-nums">
            {formatTimeSlot(slot)}
          </Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>
  </div>

  <div class="flex flex-col gap-1.5">
    <Label for="{id}-duration" class="text-xs font-medium text-muted-foreground">
      {m.calls_schedule_length_label()}
    </Label>
    <Select.Root type="single" value={String(durationMinutes)} onValueChange={pickDuration}>
      <Select.Trigger id="{id}-duration" class="h-10 tabular-nums">
        {formatDurationMinutes(durationMinutes)}
      </Select.Trigger>
      <Select.Content>
        {#each CALL_DURATION_OPTIONS as minutes (minutes)}
          <Select.Item value={String(minutes)} label={formatDurationMinutes(minutes)}>
            {formatDurationMinutes(minutes)}
          </Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>
  </div>
</div>
