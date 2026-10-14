<script module lang="ts">
  import type { LoopLaneKind } from "./labScenarioFixtures";
  import type { ConversationPhase } from "./types";
  import { m } from "@reintersect/copy/messages";

  const LANE_PHASE: Record<LoopLaneKind, ConversationPhase> = {
    waiting: "waiting",
    agreed: "agreed",
    doing: "doing",
    closed: "decided",
  };

  const LANE_COPY: Record<LoopLaneKind, { title: () => string; hint: () => string }> = {
    waiting: {
      title: () => m.circle_chat_status_waiting_on_you(),
      hint: () => m.notifications_lab_lane_waiting_hint(),
    },
    agreed: {
      title: () => m.notifications_lab_lane_agreed(),
      hint: () => m.notifications_lab_lane_agreed_hint(),
    },
    doing: {
      title: () => m.notifications_lab_section_in_motion(),
      hint: () => m.notifications_lab_lane_doing_hint(),
    },
    closed: {
      title: () => m.notifications_lab_lane_closed(),
      hint: () => m.notifications_lab_lane_closed_hint(),
    },
  };
</script>

<script lang="ts">
  import type { LoopLane } from "./labScenarioFixtures";
  import type { LabStatus } from "./types";
  import { Skeleton } from "@reintersect/ui";
  import { PhaseGlyph } from "$lib/components/circleChat/primitives";
  import LabEmpty from "./LabEmpty.svelte";
  import LabError from "./LabError.svelte";
  import LoopCard from "./LoopCard.svelte";

  interface Props {
    status: LabStatus;
    lanes: ReadonlyArray<LoopLane>;
  }

  const { status, lanes }: Props = $props();
</script>

<div class="@container/loop w-full px-4 py-6">
  {#if status === "error"}
    <LabError />
  {:else if status === "empty"}
    <LabEmpty />
  {:else}
    <div class="grid gap-4 @[64rem]/loop:grid-cols-4 @[40rem]/loop:grid-cols-2">
      {#each lanes as lane (lane.kind)}
        <section
          class="flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-2"
          aria-label={LANE_COPY[lane.kind].title()}
        >
          <header class="flex flex-col gap-0.5 px-1 pt-1">
            <p class="flex h-6 items-center gap-1.5 text-[13px] font-medium text-foreground">
              <PhaseGlyph phase={LANE_PHASE[lane.kind]} />
              {LANE_COPY[lane.kind].title()}
              {#if status === "ready"}
                <span class="tabular-nums text-muted-foreground">{lane.stacks.length}</span>
              {/if}
            </p>
            <p class="text-xs text-muted-foreground">{LANE_COPY[lane.kind].hint()}</p>
          </header>
          {#if status === "loading"}
            <Skeleton class="h-28 w-full rounded-lg" />
            <Skeleton class="h-24 w-full rounded-lg" />
          {:else}
            {#each lane.stacks as stack (stack.id)}
              <LoopCard {stack} />
            {/each}
          {/if}
        </section>
      {/each}
    </div>
  {/if}
</div>
