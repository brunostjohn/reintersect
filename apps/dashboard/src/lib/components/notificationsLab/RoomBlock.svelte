<script lang="ts">
  import type { LoopStripKind } from "$lib/components/circleChat/types";
  import type { Room } from "./labScenarioFixtures";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { LoopStripChip } from "$lib/components/circleChat/primitives";
  import StackList from "./StackList.svelte";

  interface Props {
    room: Room;
  }

  const { room }: Props = $props();

  const KINDS: ReadonlyArray<LoopStripKind> = ["waitingOnYou", "agreed", "new", "done"];
  const chips = $derived(KINDS.filter((kind) => room.counts[kind] > 0));
</script>

<section class="@container/room flex flex-col gap-2.5" aria-label={room.circle.name}>
  <header class="flex flex-wrap items-center gap-x-2 gap-y-1 px-1">
    <span class="text-lg leading-none" aria-hidden="true">{room.circle.emoji}</span>
    <h2 class="text-sm font-semibold text-foreground">{room.circle.name}</h2>
    <span class="hidden text-xs text-muted-foreground @[34rem]/room:inline">
      {m.notifications_lab_since_last_visit()}
    </span>
    <Button
      variant="ghost"
      size="sm"
      class="ms-auto h-7 gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:text-foreground"
    >
      <MessagesSquare class="size-3.5" aria-hidden="true" />
      {m.notifications_lab_action_open_chat()}
    </Button>
    {#if chips.length > 0}
      <div class="-ms-2 flex w-full flex-wrap items-center gap-0.5">
        {#each chips as kind (kind)}
          <LoopStripChip {kind} count={room.counts[kind]} />
        {/each}
      </div>
    {/if}
  </header>
  <StackList stacks={room.stacks} />
</section>
