<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import {
    TYPERS_MEMBERS_QUERY,
    typersMembersView,
  } from "$lib/components/circleChat/chat/typingStoryFixtures";
  import PaneStoryScene from "$lib/components/circleChat/pane/PaneStoryScene.svelte";
  import { STORY_VIEWER } from "$lib/components/circleChat/pane/paneStorySpecs";
  import { STORY_TEAM } from "$lib/components/circleChat/pane/paneStoryViews";
  import CircleChatViewSlot from "$lib/components/circleChat/shell/CircleChatViewSlot.svelte";
  import { MOVED_PANE_NOW, MOVED_PANE_POST_ID, movedPaneViewFor } from "./movedStoryFixtures";

  interface Props {
    theme?: StoryTheme;
  }

  const { theme }: Props = $props();
</script>

<ChatStoryProvider
  viewFor={(queryName, args) =>
    queryName === TYPERS_MEMBERS_QUERY ? typersMembersView(args) : movedPaneViewFor(queryName, args)}
  memberId={STORY_VIEWER}
  team={STORY_TEAM}
  composer
  {theme}
  width="main"
>
  <PaneStoryScene conversationId={MOVED_PANE_POST_ID} now={MOVED_PANE_NOW}>
    <CircleChatViewSlot now={MOVED_PANE_NOW} />
  </PaneStoryScene>
</ChatStoryProvider>
