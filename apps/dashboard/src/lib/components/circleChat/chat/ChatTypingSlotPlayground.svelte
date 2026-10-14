<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { StoryTypers, TypingProfilesState } from "./typingStoryFixtures";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import ChatStoryRows from "./ChatStoryRows.svelte";
  import ChatTypingSlot from "./ChatTypingSlot.svelte";
  import { CONVERSATION_SCENARIO } from "./chatScenarioFixtures";
  import { STORY_TYPERS, TYPERS_MEMBERS_QUERY, typersMembersView } from "./typingStoryFixtures";

  interface Props {
    typers?: StoryTypers;
    profiles?: TypingProfilesState;
    theme?: StoryTheme;
  }

  const { typers = "one", profiles = "complete", theme }: Props = $props();

  const rows = CONVERSATION_SCENARIO.rows.slice(-3);
</script>

<ChatStoryProvider
  {theme}
  width="main"
  typers={STORY_TYPERS[typers]}
  viewFor={(queryName, args) =>
    queryName === TYPERS_MEMBERS_QUERY
      ? typersMembersView(args, profiles)
      : { current: undefined, details: COMPLETE }}
>
  <div class="mx-auto flex w-full max-w-3xl flex-col pb-6" data-chat-typing-story="">
    <ChatStoryRows {rows} starts={CONVERSATION_SCENARIO.starts} />
    <ChatTypingSlot />
  </div>
</ChatStoryProvider>
