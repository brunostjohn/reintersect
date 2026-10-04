<script lang="ts">
  import type { CallsStoryQueryState } from "$lib/components/calls/block/storyCalls";
  import type { CallMirror } from "./callMirror";
  import type { CallRecord } from "./callRecord";
  import Gavel from "@lucide/svelte/icons/gavel";
  import { Badge } from "@reintersect/ui";
  import { mirrorConnectionFixture } from "$lib/components/calls/block/mirrorFixtures";
  import { setCallsStoryZero } from "$lib/components/calls/block/storyCalls";
  import CallsCountChip from "./CallsCountChip.svelte";
  import { provideCircleCalls } from "./circleCalls.svelte";
  import LiveCallPill from "./LiveCallPill.svelte";

  const CONNECTED = mirrorConnectionFixture("active");

  interface Props {
    calls?: readonly CallRecord[];
    mirrors?: readonly CallMirror[];
    connection?: "reintersect" | "none";
    state?: CallsStoryQueryState;
    postIds?: readonly string[];
    onMaterialize?: (queryName: string | undefined) => void;
  }

  const {
    calls = [],
    mirrors = [],
    connection = "reintersect",
    state = "ready",
    postIds = ["post-1"],
    onMaterialize,
  }: Props = $props();

  setCallsStoryZero({
    state: () => state,
    calls: () => calls,
    mirrors: () => mirrors,
    views: (queryName) =>
      queryName === "connect.forCircle" && connection === "reintersect" ? CONNECTED : undefined,
    onMaterialize: (queryName) => onMaterialize?.(queryName),
  });
  provideCircleCalls(() => "team-1");
</script>

<div class="flex max-w-2xl flex-col gap-2">
  {#each postIds as postId (postId)}
    <div class="flex items-center gap-2 rounded-xl border p-4 sm:p-6">
      <div class="size-9 shrink-0 rounded-full bg-muted sm:size-10"></div>
      <p class="min-w-0 truncate text-sm leading-none sm:text-base">Ada Lovelace posted...</p>
      <div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
        <Badge variant="secondary" class="select-none gap-1.5 rounded-full font-medium">
          <Gavel class="size-3 text-muted-foreground" />
          <span class="sr-only sm:not-sr-only">Resolved</span>
        </Badge>
        <LiveCallPill {postId} />
        <CallsCountChip {postId} />
        <span class="hidden text-sm text-muted-foreground sm:inline">2h ago</span>
      </div>
    </div>
  {/each}
</div>
