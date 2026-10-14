<script lang="ts">
  import type { ChatFollowUp } from "./followUps";
  import AlarmClock from "@lucide/svelte/icons/alarm-clock";
  import { followUpMarkerLabel } from "./followUps";

  interface Props {
    followUp: ChatFollowUp;
    now: number;
  }

  const { followUp, now }: Props = $props();
</script>

<span
  class="inline-flex h-6 min-w-0 items-center gap-1 text-xs leading-4 text-muted-foreground"
  data-chat-follow-up={followUp.id}
>
  <AlarmClock class="size-3 shrink-0" aria-hidden="true" />
  <span class="min-w-0 truncate">{followUpMarkerLabel(followUp, now)}</span>
</span>
