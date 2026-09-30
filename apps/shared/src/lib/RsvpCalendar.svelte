<script lang="ts">
  import type { RsvpCalendarLinks } from "$lib/rsvp";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import CalendarPlus from "@lucide/svelte/icons/calendar-plus";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Download from "@lucide/svelte/icons/download";
  import { m } from "@reintersect/copy/messages";
  import * as Dropdown from "@reintersect/ui/components/DropdownMenu";

  interface Props {
    calendar: RsvpCalendarLinks;
    quiet: boolean;
  }

  const { calendar, quiet }: Props = $props();

  const TRIGGER_CLASS =
    "group inline-flex min-h-9 items-center gap-1.5 rounded-sm text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const QUIET_CLASS =
    "text-muted-foreground hover:text-foreground data-[state=open]:text-foreground";
</script>

<Dropdown.Root>
  <Dropdown.Trigger class="{TRIGGER_CLASS} {quiet ? QUIET_CLASS : 'text-foreground'}">
    <CalendarPlus class="size-4 shrink-0" aria-hidden="true" />
    {m.calls_rsvp_calendar_add()}
    <ChevronDown
      class="size-3.5 shrink-0 transition-transform duration-150 ease-out group-data-[state=open]:rotate-180 motion-reduce:transition-none"
      aria-hidden="true"
    />
  </Dropdown.Trigger>
  <Dropdown.Content align="start" class="min-w-52">
    <Dropdown.Item>
      {#snippet child({ props })}
        <a {...props} href={calendar.ics}>
          <Download class="mr-2" aria-hidden="true" />
          {m.calls_rsvp_calendar_ics()}
        </a>
      {/snippet}
    </Dropdown.Item>
    <Dropdown.Item>
      {#snippet child({ props })}
        <a {...props} href={calendar.google} target="_blank" rel="noopener noreferrer">
          <ArrowUpRight class="mr-2" aria-hidden="true" />
          <!-- biome-ignore format: a line break here renders a visible space before the sr-only hint -->
          {m.calls_rsvp_calendar_google()}<span class="sr-only"
            >{` ${m.common_a11y_opens_in_new_tab()}`}</span
          >
        </a>
      {/snippet}
    </Dropdown.Item>
  </Dropdown.Content>
</Dropdown.Root>
