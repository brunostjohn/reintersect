<script module lang="ts">
  const NAV_CLASS =
    "size-7 rounded-lg border-0 bg-transparent text-muted-foreground opacity-100 hover:bg-muted/50 hover:text-primary";
  const DAY_CLASS =
    "size-8 rounded-lg text-[13px] hover:bg-muted/50 hover:text-primary [&[data-today]:not([data-selected])]:bg-transparent [&[data-today]:not([data-selected])]:font-semibold [&[data-today]:not([data-selected])]:text-primary [&[data-today]:not([data-selected])]:ring-1 [&[data-today]:not([data-selected])]:ring-inset [&[data-today]:not([data-selected])]:ring-card-foreground/20";
</script>

<script lang="ts">
  import {
    CalendarDateTime,
    type DateValue,
    fromDate,
    getLocalTimeZone,
    toCalendarDate,
    toCalendarDateTime,
    today,
  } from "@internationalized/date";
  import CalendarIcon from "@lucide/svelte/icons/calendar";
  import { Calendar as CalendarPrimitive, DateField } from "bits-ui";
  import * as Calendar from "#lib/components/ui/calendar/index.js";
  import { COMPACT_MENU_CONTENT_CLASS } from "#lib/components/ui/menuAppearance.js";
  import * as Popover from "#lib/components/ui/popover/index.js";
  import { cn } from "#lib/utils.js";

  interface Props {
    value: Date | null;
    onValueChange: (value: Date) => void;
    datePlaceholder: string;
    timeLabel: string;
    minDate?: Date;
    defaultHour?: number;
    disabled?: boolean;
    id?: string;
    class?: string;
  }

  const {
    value,
    onValueChange,
    datePlaceholder,
    timeLabel,
    minDate,
    defaultHour = 17,
    disabled = false,
    id,
    class: className,
  }: Props = $props();

  const zone = getLocalTimeZone();
  const { locale } = Intl.DateTimeFormat().resolvedOptions();
  const { hourCycle } = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions();
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
  let open = $state(false);
  const current = $derived(value ? toCalendarDateTime(fromDate(value, zone)) : undefined);
  const minValue = $derived(minDate ? toCalendarDate(fromDate(minDate, zone)) : undefined);
  const timePlaceholder = $derived.by(() => {
    const day = today(zone);
    return new CalendarDateTime(day.year, day.month, day.day, defaultHour, 0);
  });

  const pickDate = (date: DateValue | undefined) => {
    if (!date) return;
    open = false;
    onValueChange(
      new CalendarDateTime(
        date.year,
        date.month,
        date.day,
        current?.hour ?? defaultHour,
        current?.minute ?? 0,
      ).toDate(zone),
    );
  };

  const pickTime = (time: DateValue | undefined) => {
    if (!(time && current && "hour" in time)) return;
    onValueChange(current.set({ hour: time.hour, minute: time.minute }).toDate(zone));
  };
</script>

<div class={cn("flex flex-wrap items-center gap-2", className)}>
  <Popover.Root bind:open>
    <Popover.Trigger
      {id}
      {disabled}
      class="inline-flex h-8 items-center gap-2 rounded-md border border-input bg-transparent px-2.5 text-[13px] tabular-nums transition-colors hover:bg-foreground/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 data-[state=open]:bg-foreground/[0.05]"
    >
      <CalendarIcon class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span class={cn(!value && "text-muted-foreground")}>
        {value ? dateFormat.format(value) : datePlaceholder}
      </span>
    </Popover.Trigger>
    <Popover.Content
      align="start"
      data-date-time-picker=""
      class={cn(COMPACT_MENU_CONTENT_CLASS, "w-auto p-0")}
    >
      <CalendarPrimitive.Root
        type="single"
        value={current ? toCalendarDate(current) : undefined}
        {minValue}
        {locale}
        weekdayFormat="short"
        onValueChange={pickDate}
        initialFocus
        class="p-2"
      >
        {#snippet children({ months, weekdays })}
          <Calendar.Header class="px-0.5 pt-0">
            <Calendar.PrevButton class={NAV_CLASS} />
            <Calendar.Heading class="text-[13px]" />
            <Calendar.NextButton class={NAV_CLASS} />
          </Calendar.Header>
          <Calendar.Months class="mt-2">
            {#each months as month (month)}
              <Calendar.Grid>
                <Calendar.GridHead>
                  <Calendar.GridRow class="flex">
                    {#each weekdays as weekday (weekday)}
                      <Calendar.HeadCell class="w-8 text-[11px]"
                        >{weekday.slice(0, 2)}</Calendar.HeadCell
                      >
                    {/each}
                  </Calendar.GridRow>
                </Calendar.GridHead>
                <Calendar.GridBody>
                  {#each month.weeks as weekDates (weekDates)}
                    <Calendar.GridRow class="mt-0.5 w-full">
                      {#each weekDates as date (date)}
                        <Calendar.Cell
                          {date}
                          month={month.value}
                          class="size-8 [&:has([data-selected])]:rounded-lg [&:has([data-selected])]:bg-transparent"
                        >
                          <Calendar.Day class={DAY_CLASS} />
                        </Calendar.Cell>
                      {/each}
                    </Calendar.GridRow>
                  {/each}
                </Calendar.GridBody>
              </Calendar.Grid>
            {/each}
          </Calendar.Months>
        {/snippet}
      </CalendarPrimitive.Root>
    </Popover.Content>
  </Popover.Root>
  <DateField.Root
    value={current}
    placeholder={timePlaceholder}
    granularity="minute"
    hourCycle={hourCycle === "h11" || hourCycle === "h12" ? 12 : 24}
    {locale}
    disabled={disabled || !current}
    onValueChange={pickTime}
  >
    <DateField.Input
      aria-label={timeLabel}
      class="inline-flex h-8 items-center rounded-md border border-input bg-transparent px-2 text-[13px] tabular-nums focus-within:ring-2 focus-within:ring-ring data-[disabled]:opacity-50"
    >
      {#snippet children({ segments })}
        {#each segments.slice(Math.max( 0, segments.findIndex((segment) => segment.part === "hour"), )) as { part, value: text }, index (`${part}-${index}`)}
          <DateField.Segment
            {part}
            class="rounded-sm px-0.5 focus:bg-foreground/10 focus:outline-none data-[segment=literal]:px-0"
          >
            {text}
          </DateField.Segment>
        {/each}
      {/snippet}
    </DateField.Input>
  </DateField.Root>
</div>
