<script>
  import AlarmClock from "@lucide/svelte/icons/alarm-clock";
  import CalendarSync from "@lucide/svelte/icons/calendar-sync";
  import Circle from "@lucide/svelte/icons/circle";
  import Eye from "@lucide/svelte/icons/eye";
  import { m } from "@reintersect/copy/messages";
  import FilterChip from "$lib/components/home/FilterChip.svelte";
</script>

<div>
  <p class="mb-2 text-sm font-semibold uppercase text-muted-foreground">{m.home_filters_title()}</p>
  <div class="flex gap-2">
    <FilterChip icon={AlarmClock} text={m.home_filters_priority()} />
    <FilterChip icon={Circle} text={m.common_labels_circle()} />
    <FilterChip icon={CalendarSync} text={m.home_filters_follow_up()} toggle />
    <FilterChip icon={Eye} text={m.home_filters_review_requested()} toggle />
  </div>
</div>
