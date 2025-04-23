<script>
  import { Button } from "@reintersect/ui";
  import { AlarmClock, CalendarSync, ChevronDown, Circle, Eye } from "@reintersect/ui/icons";
  import FilterChip from "./FilterChip.svelte";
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
