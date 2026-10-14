<script module lang="ts">
  export type LabOption = "today" | "desk" | "activity" | "loop" | "rooms" | "brief" | "river";
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { LabStatus } from "./types";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ActivityInbox from "./ActivityInbox.svelte";
  import CatchUpBrief from "./CatchUpBrief.svelte";
  import DeskHome from "./DeskHome.svelte";
  import LoopHome from "./LoopHome.svelte";
  import {
    AGENT_DONE,
    AMBIENT,
    CALL_SOON,
    DECIDED,
    IN_MOTION,
    NEEDS_YOU,
    PROMISE,
    SNOOZED,
    WORTH_KNOWING,
  } from "./labFixtures";
  import {
    AMBIENT_WIDE,
    BRIEF,
    BRIEF_MESSAGES,
    BRIEF_SINCE,
    LOOP_LANES,
    QUIET_CIRCLES,
    RIVER_EARLIER,
    RIVER_NOW,
    RIVER_PINNED,
    RIVER_WEEK,
    RIVER_YESTERDAY,
    ROOMS,
    ROOMS_GLOBAL,
    TODAY_DONE,
  } from "./labScenarioFixtures";
  import RiverHome from "./RiverHome.svelte";
  import RoomsHome from "./RoomsHome.svelte";
  import TodayHome from "./TodayHome.svelte";

  interface Props {
    option: LabOption;
    status?: LabStatus;
    theme?: StoryTheme;
  }

  const { option, status = "ready", theme }: Props = $props();
</script>

<PrimitiveStoryFrame {theme} width="main" class="mx-auto">
  {#if option === "today"}
    <TodayHome
      {status}
      needsYou={NEEDS_YOU}
      worthKnowing={WORTH_KNOWING}
      ambient={AMBIENT}
      call={CALL_SOON}
      snoozedCount={1}
      doneToday={TODAY_DONE}
    />
  {:else if option === "desk"}
    <DeskHome
      {status}
      needsYou={NEEDS_YOU}
      inMotion={[IN_MOTION, AGENT_DONE, PROMISE]}
      decided={[DECIDED]}
      call={CALL_SOON}
    />
  {:else if option === "activity"}
    <div
      class="overflow-hidden rounded-xl border border-border/70 max-md:rounded-none max-md:border-x-0"
    >
      <ActivityInbox
        {status}
        needsYou={NEEDS_YOU}
        worthKnowing={WORTH_KNOWING}
        snoozed={[SNOOZED]}
      />
    </div>
  {:else if option === "loop"}
    <LoopHome {status} lanes={LOOP_LANES} />
  {:else if option === "rooms"}
    <RoomsHome {status} needsYou={ROOMS_GLOBAL} rooms={ROOMS} quiet={QUIET_CIRCLES} />
  {:else if option === "brief"}
    <CatchUpBrief
      {status}
      since={BRIEF_SINCE}
      messages={BRIEF_MESSAGES}
      sentences={BRIEF}
      ambient={AMBIENT}
    />
  {:else}
    <RiverHome
      {status}
      pinned={RIVER_PINNED}
      now={RIVER_NOW}
      earlier={RIVER_EARLIER}
      yesterday={RIVER_YESTERDAY}
      week={RIVER_WEEK}
      ambient={AMBIENT_WIDE}
    />
  {/if}
</PrimitiveStoryFrame>
