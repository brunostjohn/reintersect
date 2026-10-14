<script lang="ts">
  import type { Room } from "./labScenarioFixtures";
  import type { LabCircle, LabStack, LabStatus } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
  import ActivityRow from "./ActivityRow.svelte";
  import LabEmpty from "./LabEmpty.svelte";
  import LabError from "./LabError.svelte";
  import LabSection from "./LabSection.svelte";
  import RoomBlock from "./RoomBlock.svelte";
  import StackSkeleton from "./StackSkeleton.svelte";

  interface Props {
    status: LabStatus;
    needsYou: ReadonlyArray<LabStack>;
    rooms: ReadonlyArray<Room>;
    quiet: ReadonlyArray<LabCircle>;
  }

  const { status, needsYou, rooms, quiet }: Props = $props();

  const quietNames = $derived(
    new Intl.ListFormat("en", { type: "conjunction" }).format(
      quiet.map((circle) => `${circle.emoji} ${circle.name}`),
    ),
  );
</script>

<div class="mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 py-6">
  {#if status === "loading"}
    <div class="flex flex-col gap-2">
      <Skeleton class="h-4 w-24" />
      <Skeleton class="h-28 w-full rounded-xl" />
    </div>
    <StackSkeleton count={2} />
  {:else if status === "error"}
    <LabError />
  {:else if status === "empty"}
    <LabEmpty />
  {:else}
    {#if needsYou.length > 0}
      <LabSection title={m.notifications_lab_section_needs_you()} count={needsYou.length}>
        <div class="flex flex-col gap-0.5 rounded-xl border border-border/70 bg-muted/20 p-1">
          {#each needsYou as stack (stack.id)}
            <ActivityRow {stack} />
          {/each}
        </div>
      </LabSection>
    {/if}

    {#each rooms as room (room.circle.id)}
      <RoomBlock {room} />
    {/each}

    {#if quiet.length > 0}
      <p class="px-1 text-xs text-muted-foreground">
        {m.notifications_lab_quiet_circles({ circles: quietNames })}
      </p>
    {/if}
  {/if}
</div>
