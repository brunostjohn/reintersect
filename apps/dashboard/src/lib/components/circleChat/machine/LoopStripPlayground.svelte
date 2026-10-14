<script lang="ts">
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { LoopStoryState } from "./machineStoryFixtures";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { CONVERSATION_SCENARIO } from "$lib/components/circleChat/chat/chatScenarioFixtures";
  import LoopStrip from "./LoopStrip.svelte";
  import MachineStoryRows from "./MachineStoryRows.svelte";
  import { loopStripView, MACHINE_STORY_TEAM, MACHINE_STORY_VIEWER } from "./machineStoryFixtures";

  interface Props {
    variant?: LoopStoryState;
    teamId?: string;
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  const {
    variant = "all",
    teamId = MACHINE_STORY_TEAM.id,
    theme,
    width = "main",
  }: Props = $props();
</script>

<ChatStoryProvider
  viewFor={loopStripView(variant)}
  memberId={MACHINE_STORY_VIEWER}
  team={{ id: teamId, slug: MACHINE_STORY_TEAM.slug }}
  {theme}
  {width}
>
  <div
    class="mx-auto flex h-[420px] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-border/70 bg-background"
    data-loop-strip-story={variant}
  >
    <LoopStrip {teamId} />
    <div class="flex min-h-0 flex-1 flex-col justify-end overflow-hidden">
      <MachineStoryRows rows={CONVERSATION_SCENARIO.rows} />
    </div>
  </div>
</ChatStoryProvider>
