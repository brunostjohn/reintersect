<script lang="ts">
  import type { StoryDoItAnswer } from "$lib/components/calls/stories/liveFixtures";
  import type { CallDoIt, CallEcho, CallNudgeOutcome } from "$lib/components/calls/types";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { storyDoIt } from "$lib/components/calls/stories/liveFixtures";
  import ContextNow from "./ContextNow.svelte";

  interface Props {
    echoes: readonly CallEcho[];
    nudge?: CallNudgeOutcome | "hang";
    width?: number;
    doIt?: StoryDoItAnswer;
    doIts?: readonly CallDoIt[];
    doItBlocked?: boolean;
  }

  const {
    echoes,
    nudge = "sent",
    width = 360,
    doIt = "started",
    doIts = [],
    doItBlocked = false,
  }: Props = $props();

  const noop = () => undefined;

  const onnudge = () =>
    nudge === "hang" ? new Promise<CallNudgeOutcome>(noop) : Promise.resolve(nudge);

  setIsPhoneContext();
</script>

<Tooltip.Provider>
  <CallStoryFrame class="p-4">
    <div style:width="{width}px" class="max-w-full px-3">
      <ContextNow {echoes} onopen={noop} {onnudge} {doIts} ondoit={storyDoIt(doIt)} {doItBlocked} />
    </div>
  </CallStoryFrame>
</Tooltip.Provider>
