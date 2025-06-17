<script>
  import { AlarmClock, CalendarSync, Circle, Eye } from "@reintersect/ui/icons";
  import FilterChip from "./FilterChip.svelte";
</script>

<div>
  <p class="text-muted-foreground mb-2 text-sm font-semibold uppercase">Filters</p>
  <div class="flex gap-2">
    <FilterChip icon={AlarmClock} text="Priority" />
    <FilterChip icon={Circle} text="Circle" />
    <FilterChip icon={CalendarSync} text="Follow Up" toggle />
    <FilterChip icon={Eye} text="Review Requested" toggle />
  </div>
</div>
