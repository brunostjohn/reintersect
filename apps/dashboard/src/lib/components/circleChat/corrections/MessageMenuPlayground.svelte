<script lang="ts">
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { CHAT_SCENARIOS } from "$lib/components/circleChat/chat/chatScenarioFixtures";
  import CorrectionsStoryRows from "./CorrectionsStoryRows.svelte";
  import { CORRECTIONS_TEAM, CORRECTIONS_VIEWER, correctionsView } from "./correctionStoryFixtures";

  interface Props {
    scenario?: "conversation" | "unfiled";
    unfileOnMount?: string | null;
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  const {
    scenario = "conversation",
    unfileOnMount = null,
    theme,
    width = "main",
  }: Props = $props();
</script>

<ChatStoryProvider
  viewFor={correctionsView}
  memberId={CORRECTIONS_VIEWER}
  team={CORRECTIONS_TEAM}
  {theme}
  {width}
>
  <div
    class="mx-auto w-full max-w-3xl overflow-hidden rounded-lg border border-border/70 pt-2"
    data-corrections-story={scenario}
  >
    <CorrectionsStoryRows
      teamId={CORRECTIONS_TEAM.id}
      rows={CHAT_SCENARIOS[scenario].rows}
      {unfileOnMount}
    />
  </div>
</ChatStoryProvider>
