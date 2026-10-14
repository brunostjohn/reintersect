<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import MachineStoryRows from "./MachineStoryRows.svelte";
  import { citationView, MACHINE_STORY_TEAM, MACHINE_STORY_VIEWER } from "./machineStoryFixtures";
  import { ANNOTATION_SHAPE_ROWS } from "./proactiveStoryFixtures";

  interface Props {
    theme?: StoryTheme;
  }

  const { theme }: Props = $props();
</script>

<ChatStoryProvider
  viewFor={citationView}
  memberId={MACHINE_STORY_VIEWER}
  team={MACHINE_STORY_TEAM}
  {theme}
  width="main"
>
  <div class="pt-2" data-proactive-annotations="">
    <MachineStoryRows rows={ANNOTATION_SHAPE_ROWS} />
  </div>
</ChatStoryProvider>
