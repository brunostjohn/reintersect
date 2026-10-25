<script module lang="ts">
  import type { StoryZeroView } from "$lib/components/agents/storyZero";

  export type WhosThisStoryState = "people" | "crowd" | "loading" | "membersLate" | "empty";
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { VoiceLabelRejection } from "$lib/components/circleChat/tray/voiceMemoStoryFixtures";
  import { COMPLETE, UNKNOWN } from "$lib/components/agents/storyZero";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import {
    candidateView,
    crowdView,
    STORY_MEMBER_CANDIDATES,
    STORY_SENDER_MEMBER_ID,
  } from "$lib/components/circleChat/tray/voiceMemoStoryFixtures";
  import WhosThisPickerScene from "./WhosThisPickerScene.svelte";

  interface Props {
    scenario?: WhosThisStoryState;
    rejection?: VoiceLabelRejection;
    namedMeanwhile?: boolean;
    theme?: StoryTheme;
  }

  const {
    scenario = "people",
    rejection = "none",
    namedMeanwhile = false,
    theme,
  }: Props = $props();

  const viewFor = (queryName: string | undefined): StoryZeroView => {
    if (scenario === "loading") return { current: [], details: UNKNOWN };
    if (scenario === "empty") return { current: [], details: COMPLETE };
    if (scenario === "membersLate" && queryName === "people.memberPersons") {
      return { current: [], details: UNKNOWN };
    }

    const view = scenario === "crowd" ? crowdView(queryName) : candidateView(queryName);

    return view ?? { current: undefined, details: COMPLETE };
  };
</script>

<ChatStoryProvider {viewFor} {theme} width="column" memberId={STORY_SENDER_MEMBER_ID}>
  <WhosThisPickerScene
    {rejection}
    namedAs={namedMeanwhile ? (STORY_MEMBER_CANDIDATES[1] ?? null) : null}
  />
</ChatStoryProvider>
