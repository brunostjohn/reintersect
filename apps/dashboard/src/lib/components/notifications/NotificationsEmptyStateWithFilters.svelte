<script lang="ts">
  import CircleCheckBig from "@lucide/svelte/icons/circle-check-big";
  import { m } from "@reintersect/copy/messages";
</script>

<div class="flex flex-col items-center justify-center gap-1 p-10 text-center text-muted-foreground">
  <CircleCheckBig class="mb-2 size-10" />
  <p class="text-lg font-semibold">{m.notifications_empty_filtered_title()}</p>
  <p class="text-sm">{m.notifications_empty_filtered_description()}</p>
</div>
