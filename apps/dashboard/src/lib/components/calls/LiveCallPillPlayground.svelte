<script lang="ts">
  import type { CallRecord } from "./callRecord";
  import Gavel from "@lucide/svelte/icons/gavel";
  import { Badge } from "@reintersect/ui";
  import { setCallsStoryZero } from "$lib/components/calls/block/storyCalls";
  import CallsCountChip from "./CallsCountChip.svelte";
  import { provideCircleCalls } from "./circleCalls.svelte";
  import LiveCallPill from "./LiveCallPill.svelte";

  interface Props {
    calls?: readonly CallRecord[];
  }

  const { calls = [] }: Props = $props();

  setCallsStoryZero({
    calls: () => calls,
  });
  provideCircleCalls(() => "team-1");
</script>

<div class="flex max-w-2xl items-center gap-2 rounded-xl border p-4 sm:p-6">
  <div class="size-9 shrink-0 rounded-full bg-muted sm:size-10"></div>
  <p class="min-w-0 truncate text-sm leading-none sm:text-base">Ada Lovelace posted...</p>
  <div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
    <Badge variant="secondary" class="select-none gap-1.5 rounded-full font-medium">
      <Gavel class="size-3 text-muted-foreground" />
      <span class="sr-only sm:not-sr-only">Resolved</span>
    </Badge>
    <LiveCallPill postId="post-1" />
    <CallsCountChip postId="post-1" />
    <span class="hidden text-sm text-muted-foreground sm:inline">2h ago</span>
  </div>
</div>
