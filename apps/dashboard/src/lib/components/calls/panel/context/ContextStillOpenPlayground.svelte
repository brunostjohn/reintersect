<script lang="ts">
  import type { CallAgenda } from "$lib/components/calls/types";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { onMount } from "svelte";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import ContextStillOpen from "./ContextStillOpen.svelte";

  interface Props {
    agenda: CallAgenda | null;
    steps?: readonly CallAgenda[];
    width?: number;
  }

  const { agenda: initial, steps = [], width = 360 }: Props = $props();

  const FIRST_STEP_MS = 300;
  const STEP_MS = 2400;

  let agenda = $state.raw<CallAgenda | null>(null);

  const noop = () => undefined;

  onMount(() => {
    agenda = initial;

    const timers = steps.map((step, index) =>
      setTimeout(() => (agenda = step), FIRST_STEP_MS + index * STEP_MS),
    );

    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  });

  setIsPhoneContext();
</script>

<Tooltip.Provider>
  <CallStoryFrame class="p-4">
    <div style:width="{width}px" class="max-w-full px-3">
      <ContextStillOpen {agenda} onopen={noop} />
    </div>
  </CallStoryFrame>
</Tooltip.Provider>
