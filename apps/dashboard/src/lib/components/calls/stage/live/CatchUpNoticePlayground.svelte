<script lang="ts">
  import type { CallCatchUp } from "$lib/components/calls/types";
  import { Button } from "@reintersect/ui";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import CatchUpNotice from "./CatchUpNotice.svelte";

  interface Props {
    catchUp: CallCatchUp;
  }

  const { catchUp }: Props = $props();

  const PEOPLE = ["Grace Hopper", "Priya from Northwind", "Sam Altmore", "Noor Haddad"];

  let shown = $state(true);
</script>

<CallStoryFrame class="flex h-dvh flex-col gap-3 p-3">
  <div class="relative min-h-0 flex-1 overflow-hidden rounded-xl">
    <div class="grid size-full grid-cols-2 gap-2">
      {#each PEOPLE as person (person)}
        <div class="flex items-end rounded-xl bg-muted p-3 text-xs text-muted-foreground">
          {person}
        </div>
      {/each}
    </div>

    <div
      class="pointer-events-none absolute inset-x-0 top-2 z-10 flex flex-col items-center gap-2 px-2 [&>*]:pointer-events-auto"
    >
      {#if shown}
        <CatchUpNotice {catchUp} onDismiss={() => (shown = false)} />
      {/if}
    </div>
  </div>

  {#if !shown}
    <div class="flex justify-center">
      <Button variant="outline" size="sm" class="h-7" onclick={() => (shown = true)}>
        Show the card again
      </Button>
    </div>
  {/if}
</CallStoryFrame>
