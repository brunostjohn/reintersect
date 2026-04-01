<script>
  import AlarmClock from "@lucide/svelte/icons/alarm-clock";
  import CalendarSync from "@lucide/svelte/icons/calendar-sync";
  import Circle from "@lucide/svelte/icons/circle";
  import Eye from "@lucide/svelte/icons/eye";
  import FilterChip from "$lib/components/home/FilterChip.svelte";
</script>

<div>
  <p class="mb-2 text-sm font-semibold uppercase text-muted-foreground">Filters</p>
  <div class="flex gap-2">
    <FilterChip icon={AlarmClock} text="Priority" />
    <FilterChip icon={Circle} text="Circle" />
    <FilterChip icon={CalendarSync} text="Follow Up" toggle />
    <FilterChip icon={Eye} text="Review Requested" toggle />
  </div>
</div>
