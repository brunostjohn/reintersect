<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { MACHINE_STORY_TEAM, MACHINE_STORY_VIEWER } from "./machineStoryFixtures";
  import ProactiveStoryScene from "./ProactiveStoryScene.svelte";
  import { proactiveStoryView } from "./proactiveRichStoryFixtures";
  import { ANNOTATION_SHAPE_ROWS } from "./proactiveStoryFixtures";

  interface Props {
    theme?: StoryTheme;
  }

  const { theme }: Props = $props();
</script>

<ChatStoryProvider
  viewFor={proactiveStoryView}
  memberId={MACHINE_STORY_VIEWER}
  team={MACHINE_STORY_TEAM}
  {theme}
  width="main"
>
  <div class="pt-2" data-proactive-annotations="">
    <ProactiveStoryScene rows={ANNOTATION_SHAPE_ROWS} />
  </div>
</ChatStoryProvider>
