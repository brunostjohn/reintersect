<script lang="ts">
  import type { ComponentProps } from "svelte";
  import type { HarnessToolTimings } from "./types";
  import ActivityStoryProvider from "$lib/components/agents/activity/ActivityStoryProvider.svelte";
  import { FIXTURE_CONVERSATION_ID } from "$lib/components/agents/activity/taskFixtures";
  import ChainSegmentItems from "$lib/components/agents/rows/ChainSegmentItems.svelte";
  import HarnessDetailStoryHost from "./HarnessDetailStoryHost.svelte";
  import { harnessTurnItems } from "./harnessCoverageFixtures";

  type ActivityProps = Omit<ComponentProps<typeof ActivityStoryProvider>, "children">;

  type DetailProps = Pick<ComponentProps<typeof HarnessDetailStoryHost>, "detail" | "opened">;

  interface Props extends ActivityProps, DetailProps {
    parts: ReadonlyArray<unknown>;
    active: boolean;
    toolTiming?: HarnessToolTimings;
  }

  const { parts, active, toolTiming, detail, opened, tasks, turnLive, navigation }: Props =
    $props();

  const nowMs = Date.now();

  const turn = $derived(harnessTurnItems(parts));
  const harness = $derived({ live: active, toolTiming });
</script>

<ActivityStoryProvider {tasks} turnLive={turnLive ?? active} {navigation}>
  <HarnessDetailStoryHost fullParts={turn.fullParts} live={active} {toolTiming} {detail} {opened}>
    <ChainSegmentItems
      items={turn.items}
      chainActive={active}
      open
      {nowMs}
      conversationId={FIXTURE_CONVERSATION_ID}
      {harness}
    />
  </HarnessDetailStoryHost>
</ActivityStoryProvider>
