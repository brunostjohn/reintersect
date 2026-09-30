<script lang="ts">
  import type { UpcomingCall } from "./types";
  import { setCallsStoryZero } from "$lib/components/calls/block/storyCalls";
  import UpcomingCalls from "./UpcomingCalls.svelte";

  interface Props {
    calls?: readonly UpcomingCall[];
    width?: number;
  }

  const { calls = [], width = 1024 }: Props = $props();

  setCallsStoryZero({
    views: (queryName) => (queryName === "calls.upcomingForMember" ? calls : undefined),
  });
</script>

<div class="flex flex-col gap-6" style:max-width="{width}px">
  <UpcomingCalls />
  <p class="text-xs text-muted-foreground">Notifications start here.</p>
</div>
